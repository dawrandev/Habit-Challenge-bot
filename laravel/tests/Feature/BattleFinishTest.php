<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\BattleStatus;
use App\Enums\Cadence;
use App\Enums\CompletionStatus;
use App\Enums\StakeDecision;
use App\Enums\StakeKind;
use App\Models\Battle;
use App\Models\BattleParticipant;
use App\Models\BattleStake;
use App\Models\Challenge;
use App\Models\Completion;
use App\Models\User;
use App\Services\BattleClosingService;
use App\Services\Telegram\NotificationService;
use App\Services\Telegram\TelegramClient;
use App\Support\Clock;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Duel yakuni: o'z vaqtida yopilish, natija xabarining ishonchli yetkazilishi
 * va taslim bo'lish.
 */
class BattleFinishTest extends TestCase
{
    use RefreshDatabase;

    private const TG_ME = 8001;

    private const TG_RIVAL = 8002;

    /** @var list<array{to: int, text: string, path: string}> */
    private array $sent = [];

    /** Telegram yetkazib berdimi (false — vaqtincha xato) */
    private bool $deliver = true;

    private User $me;

    private User $rival;

    protected function setUp(): void
    {
        parent::setUp();

        $test = $this;
        $this->instance(NotificationService::class, new class($test) extends NotificationService
        {
            public function __construct(private BattleFinishTest $test)
            {
                parent::__construct(new TelegramClient);
            }

            public function notify(iterable $telegramIds, string $text): void
            {
                foreach ($telegramIds as $id) {
                    $this->test->record((int) $id, $text, '');
                }
            }

            public function notifyWithApp(int $telegramId, string $text, string $buttonText, string $path = '/'): bool
            {
                return $this->test->record($telegramId, $text, $path);
            }
        });

        $this->me = User::create(['telegram_id' => self::TG_ME, 'first_name' => 'Men']);
        $this->rival = User::create(['telegram_id' => self::TG_RIVAL, 'first_name' => 'Raqib']);
    }

    public function record(int $to, string $text, string $path): bool
    {
        if ($this->deliver) {
            $this->sent[] = ['to' => $to, 'text' => $text, 'path' => $path];
        }

        return $this->deliver;
    }

    /** @return list<string> */
    private function sentTo(int $tg): array
    {
        return array_values(array_map(
            fn (array $m) => $m['text'],
            array_filter($this->sent, fn (array $m) => $m['to'] === $tg),
        ));
    }

    private function asTg(int $telegramId): self
    {
        return $this->withHeader('X-Dev-Telegram-Id', (string) $telegramId);
    }

    /**
     * @return array{battle: Battle, challenge: Challenge}
     */
    private function battle(int $startDaysAgo, int $endInDays, BattleStatus $status = BattleStatus::Active, bool $withRival = true): array
    {
        $today = Clock::todayLocal();
        $battle = Battle::create([
            'title' => 'Duel',
            'status' => $status,
            'period_days' => $startDaysAgo + $endInDays + 1,
            'start_date' => $today->subDays($startDaysAgo)->toDateString(),
            'end_date' => $today->addDays($endInDays)->toDateString(),
            'timezone' => config('telegram.timezone'),
            'created_by' => $this->me->id,
            'invite_token' => Str::random(12),
        ]);

        BattleParticipant::create(['battle_id' => $battle->id, 'user_id' => $this->me->id, 'accepted' => true]);
        if ($withRival) {
            BattleParticipant::create(['battle_id' => $battle->id, 'user_id' => $this->rival->id, 'accepted' => true]);
        }

        $challenge = Challenge::create([
            'battle_id' => $battle->id,
            'name' => 'Sport',
            'icon' => '🏃',
            'cadence' => Cadence::Daily,
            'weekdays' => [],
            'start_date' => $battle->start_date->toDateString(),
            'pending' => false,
        ]);

        return ['battle' => $battle, 'challenge' => $challenge];
    }

    private function approve(Challenge $challenge, User $user, int $daysAgo): void
    {
        Completion::create([
            'challenge_id' => $challenge->id,
            'user_id' => $user->id,
            'day' => Clock::todayLocal()->subDays($daysAgo)->toDateString(),
            'status' => CompletionStatus::Approved,
            'submitted_at' => now(),
            'resolved_at' => now(),
            'file_id' => 'test',
        ]);
    }

    private function addStakes(Battle $battle): void
    {
        foreach ([$this->me, $this->rival] as $user) {
            BattleStake::create([
                'battle_id' => $battle->id, 'kind' => StakeKind::Prize->value,
                'proposed_by' => $user->id, 'text' => "{$user->first_name} sovg'asi",
            ]);
        }
        BattleStake::create([
            'battle_id' => $battle->id, 'kind' => StakeKind::Penalty->value, 'proposed_by' => $this->me->id,
            'text' => '50 marta otjimaniya', 'chosen_via' => StakeDecision::Agreement->value,
        ]);
    }

    // --- O'z vaqtida yopilish ---------------------------------------------

    public function test_battle_whose_last_day_was_yesterday_is_closed_and_announced_to_both(): void
    {
        ['battle' => $battle, 'challenge' => $c] = $this->battle(4, -1);
        $this->approve($c, $this->me, 2);

        $this->artisan('battle:close-day')->assertSuccessful();

        $battle->refresh();
        $this->assertSame(BattleStatus::Finished, $battle->status);
        $this->assertSame($this->me->id, $battle->winner_id);
        $this->assertNotNull($battle->announced_at);

        $this->assertStringContainsString('SEN YUTDING', $this->sentTo(self::TG_ME)[0]);
        $this->assertStringContainsString('yutqazding', $this->sentTo(self::TG_RIVAL)[0]);
        $this->assertStringContainsString('Hisob:', $this->sentTo(self::TG_RIVAL)[0]);
    }

    public function test_battle_ending_today_is_not_closed_yet(): void
    {
        ['battle' => $battle] = $this->battle(4, 0);

        $this->artisan('battle:close-day')->assertSuccessful();

        $this->assertSame(BattleStatus::Active, $battle->fresh()->status);
        $this->assertSame([], $this->sent);
    }

    public function test_failed_announcement_is_retried_on_next_run_and_not_duplicated(): void
    {
        ['battle' => $battle] = $this->battle(4, -1);

        $this->deliver = false;
        $this->artisan('battle:close-day')->assertSuccessful();
        $this->assertSame(BattleStatus::Finished, $battle->fresh()->status);
        $this->assertNull($battle->fresh()->announced_at, 'yetkazilmadi — qayta urinish kerak');

        $this->deliver = true;
        $this->artisan('battle:close-day')->assertSuccessful();
        $this->assertNotNull($battle->fresh()->announced_at);
        $this->assertCount(1, $this->sentTo(self::TG_ME));

        $this->artisan('battle:close-day')->assertSuccessful();
        $this->assertCount(1, $this->sentTo(self::TG_ME), 'ikkinchi marta yuborilmaydi');
    }

    public function test_opening_an_expired_battle_closes_and_announces_it(): void
    {
        ['battle' => $battle] = $this->battle(4, -1);

        $this->asTg(self::TG_RIVAL)->getJson("/api/battles/{$battle->id}")->assertOk();

        $this->assertSame(BattleStatus::Finished, $battle->fresh()->status);
        $this->assertCount(1, $this->sentTo(self::TG_ME));
        $this->assertCount(1, $this->sentTo(self::TG_RIVAL));
    }

    // --- Taslim bo'lish ---------------------------------------------------

    public function test_forfeit_makes_the_rival_the_winner_and_notifies_both(): void
    {
        ['battle' => $battle, 'challenge' => $c] = $this->battle(2, 5);
        $this->approve($c, $this->me, 1);

        $this->asTg(self::TG_ME)->postJson("/api/battles/{$battle->id}/forfeit")
            ->assertOk()
            ->assertJsonPath('status', 'finished');

        $battle->refresh();
        $this->assertSame(BattleStatus::Finished, $battle->status);
        $this->assertSame($this->rival->id, $battle->winner_id, 'taslim bo\'lgan yutqazadi — hatto ochkosi ko\'p bo\'lsa ham');
        $this->assertSame($this->me->id, $battle->forfeited_by);

        $this->assertStringContainsString("taslim bo'lding", $this->sentTo(self::TG_ME)[0]);
        $this->assertStringContainsString('SEN YUTDING', $this->sentTo(self::TG_RIVAL)[0]);

        $this->asTg(self::TG_RIVAL)->getJson("/api/battles/{$battle->id}")
            ->assertOk()
            ->assertJsonPath('result.you_won', true)
            ->assertJsonPath('result.forfeited_by', $this->me->id)
            ->assertJsonPath('result.you_forfeited', false);
    }

    public function test_forfeited_battle_score_is_frozen_while_the_period_would_still_run(): void
    {
        ['battle' => $battle, 'challenge' => $c] = $this->battle(2, 5);
        $this->approve($c, $this->rival, 1);

        $this->asTg(self::TG_ME)->postJson("/api/battles/{$battle->id}/forfeit")->assertOk();
        $before = $this->asTg(self::TG_RIVAL)->getJson("/api/battles/{$battle->id}")->json('players');

        $this->travel(3)->days();
        $after = $this->asTg(self::TG_RIVAL)->getJson("/api/battles/{$battle->id}")->json('players');

        $this->assertEquals(array_column($before, 'score'), array_column($after, 'score'));
    }

    public function test_forfeit_with_stakes_owes_the_prize_and_the_penalty(): void
    {
        ['battle' => $battle] = $this->battle(2, 5);
        $this->addStakes($battle);

        $this->asTg(self::TG_ME)->postJson("/api/battles/{$battle->id}/forfeit")->assertOk();

        $obligations = $this->asTg(self::TG_ME)->getJson("/api/battles/{$battle->id}")->json('result.obligations');
        $mine = array_values(array_filter($obligations, fn (array $o) => $o['is_mine']));

        $this->assertEqualsCanonicalizing(['prize', 'penalty'], array_column($mine, 'kind'));
        $this->assertStringContainsString("taslim bo'lgani uchun", $this->sentTo(self::TG_ME)[0]);
    }

    public function test_forfeit_before_start_cancels_the_battle(): void
    {
        ['battle' => $battle] = $this->battle(0, 6, BattleStatus::Negotiating);

        $this->asTg(self::TG_RIVAL)->postJson("/api/battles/{$battle->id}/forfeit")
            ->assertOk()
            ->assertJsonPath('status', 'cancelled');

        $battle->refresh();
        $this->assertSame(BattleStatus::Cancelled, $battle->status);
        $this->assertNull($battle->winner_id);
        $this->assertStringContainsString('bekor qildi', $this->sentTo(self::TG_ME)[0]);
        $this->assertSame([], $this->sentTo(self::TG_RIVAL));
    }

    public function test_cancelled_invite_cannot_be_accepted(): void
    {
        ['battle' => $battle] = $this->battle(0, 6, BattleStatus::Pending, withRival: false);
        $this->asTg(self::TG_ME)->postJson("/api/battles/{$battle->id}/forfeit")->assertOk();

        $this->asTg(self::TG_RIVAL)->postJson("/api/battles/{$battle->invite_token}/accept")->assertStatus(409);
    }

    public function test_third_person_cannot_join_an_active_battle(): void
    {
        ['battle' => $battle] = $this->battle(1, 5);
        User::create(['telegram_id' => 8003, 'first_name' => 'Uchinchi']);

        $this->asTg(8003)->postJson("/api/battles/{$battle->invite_token}/accept")->assertStatus(409);
        $this->assertSame(2, $battle->participants()->count());
    }

    public function test_finished_battle_cannot_be_forfeited_and_outsider_cannot_forfeit(): void
    {
        ['battle' => $battle] = $this->battle(4, -1);
        User::create(['telegram_id' => 8003, 'first_name' => 'Begona']);

        $this->asTg(8003)->postJson("/api/battles/{$battle->id}/forfeit")->assertStatus(403);
        $this->asTg(self::TG_ME)->postJson("/api/battles/{$battle->id}/forfeit")->assertStatus(409);

        // Davri tugagan duel taslim bo'lish o'rniga oddiy yo'l bilan yopiladi
        $this->assertSame(BattleStatus::Finished, $battle->fresh()->status);
        $this->assertNull($battle->fresh()->forfeited_by);
    }

    // --- Telegram xatolari jim yutilmasin ---------------------------------

    public function test_html_parse_error_falls_back_to_plain_text(): void
    {
        config(['telegram.bot_token' => 'TEST']);
        $calls = [];
        Http::fake(function ($request) use (&$calls) {
            $calls[] = $request->data();

            return isset($request->data()['parse_mode'])
                ? Http::response(['ok' => false, 'description' => "Bad Request: can't parse entities"], 400)
                : Http::response(['ok' => true], 200);
        });

        $ok = (new TelegramClient)->sendWebApp(1, '<b>Ali <3</b>', 'Ochish', 'https://x.test/');

        $this->assertTrue($ok);
        $this->assertCount(2, $calls);
        $this->assertSame('Ali <3', $calls[1]['text']);
        $this->assertArrayHasKey('reply_markup', $calls[1]);
    }

    public function test_server_error_is_reported_as_not_delivered(): void
    {
        config(['telegram.bot_token' => 'TEST']);
        Http::fake(fn () => Http::response(['ok' => false, 'description' => 'Too Many Requests'], 429));

        $this->assertFalse((new TelegramClient)->sendMessage(1, 'salom'));
    }
}
