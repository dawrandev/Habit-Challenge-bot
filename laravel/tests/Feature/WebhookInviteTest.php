<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\BattleStatus;
use App\Enums\Cadence;
use App\Models\Battle;
use App\Models\BattleParticipant;
use App\Models\Challenge;
use App\Models\User;
use App\Support\Clock;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** /start taklif havolasi bilan kelganda bot kim chaqirayotganini aytadi. */
class WebhookInviteTest extends TestCase
{
    use RefreshDatabase;

    /** @return list<array<string, mixed>> */
    private function start(string $param): array
    {
        config(['telegram.bot_token' => 'TEST', 'telegram.webhook_secret' => '']);
        $sent = [];
        Http::fake(function ($request) use (&$sent) {
            $sent[] = $request->data();

            return Http::response(['ok' => true]);
        });

        $this->postJson('/api/telegram/webhook', [
            'message' => ['text' => "/start {$param}", 'chat' => ['id' => 555]],
        ])->assertOk();

        return $sent;
    }

    private function battle(BattleStatus $status): Battle
    {
        $owner = User::create(['telegram_id' => 1, 'first_name' => 'Ali <3']);
        $today = Clock::todayLocal();
        $battle = Battle::create([
            'title' => 'Dekabr dueli', 'status' => $status, 'period_days' => 7,
            'start_date' => $today->toDateString(), 'end_date' => $today->addDays(6)->toDateString(),
            'timezone' => 'Asia/Tashkent', 'created_by' => $owner->id, 'invite_token' => 'tok123',
        ]);
        BattleParticipant::create(['battle_id' => $battle->id, 'user_id' => $owner->id, 'accepted' => true]);
        Challenge::create([
            'battle_id' => $battle->id, 'name' => 'Kitob', 'icon' => '📖', 'cadence' => Cadence::Daily,
            'weekdays' => [], 'start_date' => $today->toDateString(), 'pending' => false,
        ]);

        return $battle;
    }

    public function test_invite_start_names_the_inviter_and_the_battle(): void
    {
        $this->battle(BattleStatus::Pending);

        $sent = $this->start('battle_tok123');

        $this->assertStringContainsString('Ali &lt;3', $sent[0]['text']);
        $this->assertStringContainsString('Dekabr dueli', $sent[0]['text']);
        $this->assertStringContainsString('7 kun', $sent[0]['text']);
        $this->assertStringContainsString('📖 Kitob', $sent[0]['text']);
        $this->assertStringContainsString('tgWebAppStartParam=battle_tok123', $sent[0]['reply_markup']['inline_keyboard'][0][0]['web_app']['url']);
    }

    public function test_closed_invite_says_so(): void
    {
        $this->battle(BattleStatus::Active);

        $this->assertStringContainsString('endi ochiq emas', $this->start('battle_tok123')[0]['text']);
    }

    public function test_plain_start_gets_the_generic_greeting(): void
    {
        $this->assertStringContainsString('odat dueli', $this->start('')[0]['text']);
    }
}
