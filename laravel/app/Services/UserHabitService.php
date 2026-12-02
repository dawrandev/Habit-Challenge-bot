<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Challenge;
use App\Models\User;
use App\Models\UserHabit;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\Log;

/**
 * Saqlangan odatlar — "har duelda odatlarni qaytadan yozmaslik uchun".
 *
 * Odat duelda ishlatilgan zahoti (yaratish, qo'shish, qabul qilish) shu
 * yerga avtomatik yoziladi; keyingi duelda ro'yxatdan tanlanadi.
 */
class UserHabitService
{
    /**
     * @return Collection<int, UserHabit>
     */
    public function listFor(User $user): Collection
    {
        return UserHabit::where('user_id', $user->id)
            ->orderByDesc('last_used_at')
            ->orderByDesc('id')
            ->get();
    }

    /**
     * Challenge'ni foydalanuvchining odatlariga saqlaydi (bor bo'lsa yangilaydi).
     *
     * Asosiy amalni (duel yaratish va h.k.) HECH QACHON buzmasligi kerak —
     * xato bo'lsa faqat log'ga yoziladi.
     */
    public function remember(User|int $user, Challenge $challenge): void
    {
        $userId = $user instanceof User ? $user->id : $user;
        $key = self::keyFor($challenge->name, $challenge->template_key);
        if ($key === null) {
            return;
        }

        try {
            UserHabit::updateOrCreate(
                ['user_id' => $userId, 'key' => $key],
                [
                    'template_key' => $challenge->template_key,
                    'name' => trim((string) $challenge->name),
                    'description' => $challenge->description,
                    'icon' => $challenge->icon ?: '🎯',
                    'cadence' => $challenge->cadence,
                    'weekdays' => $challenge->weekdaysList(),
                    'proof_type' => $challenge->proof_type,
                    'remind_at' => $challenge->remind_at,
                    'last_used_at' => now(),
                ],
            );
        } catch (\Throwable $e) {
            Log::warning('user_habits.remember failed', ['user' => $userId, 'error' => $e->getMessage()]);
        }
    }

    /**
     * @param  iterable<Challenge>  $challenges
     */
    public function rememberAll(User|int $user, iterable $challenges): void
    {
        foreach ($challenges as $challenge) {
            if (! $challenge->pending) {
                $this->remember($user, $challenge);
            }
        }
    }

    public function delete(User $user, int $habitId): void
    {
        UserHabit::where('user_id', $user->id)->whereKey($habitId)->firstOrFail()->delete();
    }

    public static function keyFor(?string $name, ?string $templateKey): ?string
    {
        $name = trim((string) $name);
        if ($name !== '') {
            return mb_substr(mb_strtolower($name), 0, 140);
        }

        return $templateKey ? 'tpl:'.$templateKey : null;
    }
}
