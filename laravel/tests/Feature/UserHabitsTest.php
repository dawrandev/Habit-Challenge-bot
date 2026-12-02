<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\BattleStatus;
use App\Models\Battle;
use App\Models\User;
use App\Models\UserHabit;
use App\Support\Clock;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Saqlangan odatlar — har duelda qaytadan yozmaslik uchun, va taklifni
 * yaratuvchi shartlari bilan bir bosishda qabul qilish.
 */
class UserHabitsTest extends TestCase
{
    use RefreshDatabase;

    private const TG_A = 9001;

    private const TG_B = 9002;

    private function asTg(int $telegramId): self
    {
        return $this->withHeader('X-Dev-Telegram-Id', (string) $telegramId);
    }

    /** @param  array<string, mixed>  $overrides */
    private function createBattle(array $overrides = []): Battle
    {
        $today = Clock::todayLocal();

        $this->asTg(self::TG_A)->postJson('/api/battles', array_merge([
            'title' => 'Duel',
            'start_date' => $today->toDateString(),
            'end_date' => $today->addDays(6)->toDateString(),
            'challenges' => [
                ['name' => 'Kitob o\'qish', 'icon' => '📖', 'cadence' => 'daily', 'weekdays' => [], 'remind_at' => '21:00'],
                ['template_key' => 'sport', 'name' => '', 'icon' => '🏃', 'cadence' => 'weekly_days', 'weekdays' => [0, 2, 4]],
            ],
        ], $overrides))->assertOk();

        return Battle::latest('id')->firstOrFail();
    }

    public function test_habits_used_in_a_battle_are_saved_for_the_creator(): void
    {
        $this->createBattle();

        $habits = $this->asTg(self::TG_A)->getJson('/api/habits')->assertOk()->json();

        $this->assertCount(2, $habits);
        $reading = collect($habits)->firstWhere('name', 'Kitob o\'qish');
        $this->assertSame('📖', $reading['icon']);
        $this->assertSame('21:00', $reading['remind_at']);
        $this->assertArrayNotHasKey('user_id', $reading);
        $sport = collect($habits)->firstWhere('template_key', 'sport');
        $this->assertSame([0, 2, 4], $sport['weekdays']);
    }

    public function test_same_habit_is_not_duplicated_across_battles(): void
    {
        $this->createBattle();
        $this->travel(5)->minutes();
        $this->createBattle(['challenges' => [
            ['name' => 'KITOB O\'QISH ', 'icon' => '📚', 'cadence' => 'daily', 'weekdays' => []],
        ]]);

        $habits = $this->asTg(self::TG_A)->getJson('/api/habits')->json();

        $this->assertCount(2, $habits);
        // Oxirgi ishlatilgani — birinchi, va yangi sozlamalari bilan
        $this->assertSame('📚', $habits[0]['icon']);
    }

    public function test_invited_friend_also_gets_the_battle_habits(): void
    {
        $battle = $this->createBattle();

        $this->asTg(self::TG_B)->postJson("/api/battles/{$battle->invite_token}/accept")->assertOk();

        $this->asTg(self::TG_B)->getJson('/api/habits')->assertOk()->assertJsonCount(2);
    }

    public function test_habit_can_be_deleted_only_by_its_owner(): void
    {
        $this->createBattle();
        User::create(['telegram_id' => self::TG_B, 'first_name' => 'B']);
        $habit = UserHabit::firstOrFail();

        $this->asTg(self::TG_B)->deleteJson("/api/habits/{$habit->id}")->assertNotFound();
        $this->asTg(self::TG_A)->deleteJson("/api/habits/{$habit->id}")->assertOk();

        $this->assertDatabaseMissing('user_habits', ['id' => $habit->id]);
    }

    public function test_friend_can_accept_creator_terms_in_one_step_and_battle_starts(): void
    {
        $battle = $this->createBattle(['stakes' => ['prize' => 'Kofe', 'penalty' => '100 push-up']]);

        $this->asTg(self::TG_B)
            ->postJson("/api/battles/{$battle->invite_token}/accept", ['stakes' => ['agree' => true]])
            ->assertOk();

        $battle->refresh();
        $this->assertSame(BattleStatus::Active, $battle->status);

        $stakes = $this->asTg(self::TG_B)->getJson("/api/battles/{$battle->id}")->json('stakes');
        $this->assertSame('100 push-up', $stakes['penalty']['chosen']['text']);
        // Do'st yutug'ini aytmagan — yaratuvchiniki unga ham amal qiladi
        $this->assertSame(['Kofe', 'Kofe'], array_column($stakes['prize']['options'], 'text'));
    }
}
