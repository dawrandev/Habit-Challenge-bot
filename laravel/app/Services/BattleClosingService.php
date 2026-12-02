<?php

declare(strict_types=1);

namespace App\Services;

use App\Domain\Scoring\WinnerResolver;
use App\Enums\BattleStatus;
use App\Enums\CompletionStatus;
use App\Enums\StakeKind;
use App\Models\Battle;
use App\Models\BattleParticipant;
use App\Models\Completion;
use App\Models\User;
use App\Services\Telegram\NotificationService;
use App\Support\Clock;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

/**
 * Kunlik yopish + auto-tasdiq + g'olibni aniqlash — SPEC §4, §5, §11.
 */
class BattleClosingService
{
    public function __construct(
        private readonly ScoringService $scoring,
        private readonly WinnerResolver $winnerResolver,
        private readonly NotificationService $notifications,
        private readonly BattleStakeService $stakes,
        private readonly StakeObligationService $obligations,
    ) {}

    /**
     * 24s tekshirilmagan hisobotlarni avtomatik tasdiqlaydi — SPEC §11.
     */
    public function autoApproveOverdue(): int
    {
        $cutoff = now()->subHours((int) config('telegram.verify_deadline_hours'));

        $pending = Completion::where('status', CompletionStatus::Pending->value)
            ->where('submitted_at', '<', $cutoff)
            ->get();

        foreach ($pending as $completion) {
            $completion->update([
                'status' => CompletionStatus::AutoApproved,
                'resolved_at' => now(),
            ]);
        }

        return $pending->count();
    }

    /**
     * Kechagi va oldingi navbatdagi kunlarda hisobot bo'lmasa → missed.
     */
    public function markMissed(): int
    {
        $today = Clock::todayLocal();
        $count = 0;

        foreach (Battle::with(['challenges', 'participants'])->where('status', BattleStatus::Active->value)->get() as $battle) {
            $lastDay = CarbonImmutable::parse($battle->end_date->toDateString())->min($today->subDay());

            foreach ($battle->challenges as $challenge) {
                $day = CarbonImmutable::parse($challenge->start_date->toDateString());

                while ($day->lessThanOrEqualTo($lastDay)) {
                    if ($challenge->cadence->isDue($day, $challenge->weekdaysList())) {
                        foreach ($battle->participants as $participant) {
                            $exists = Completion::where('challenge_id', $challenge->id)
                                ->where('user_id', $participant->user_id)
                                ->whereDate('day', $day->toDateString())
                                ->exists();

                            if (! $exists) {
                                Completion::create([
                                    'challenge_id' => $challenge->id,
                                    'user_id' => $participant->user_id,
                                    'day' => $day->toDateString(),
                                    'status' => CompletionStatus::Missed,
                                ]);
                                $count++;
                            }
                        }
                    }
                    $day = $day->addDay();
                }
            }
        }

        return $count;
    }

    /**
     * Faol battle'lardagi ishtirokchi ballarini qayta hisoblaydi.
     */
    public function recomputeScores(): void
    {
        foreach (Battle::with(['challenges', 'participants'])->where('status', BattleStatus::Active->value)->get() as $battle) {
            foreach ($battle->participants as $participant) {
                $participant->update([
                    'score' => $this->scoring->forParticipant($battle, $participant->user_id)['score'],
                ]);
            }
        }
    }

    /**
     * Davri tugagan battle'larni yakunlaydi, g'olibni aniqlaydi — SPEC §4.
     *
     * Duel OXIRGI KUN TUGASHI BILAN yopiladi — ya'ni oxirgi ilova kunidan
     * keyingi kun boshlanganda (`day_start_hour`, default 04:00). Avval yana
     * bir kun "kechagi hisobot" oynasi kutilardi va natija bir kun kech kelardi;
     * endi oxirgi kun uchun imkoniyat — o'sha kechaning 04:00 gacha davomi.
     */
    public function finishDue(): int
    {
        $count = 0;

        $battles = Battle::with(['challenges', 'participants.user'])
            ->where('status', BattleStatus::Active->value)
            ->whereDate('end_date', '<', Clock::todayLocal()->toDateString())
            ->get();

        foreach ($battles as $battle) {
            $this->close($battle);
            $count++;
        }

        return $count;
    }

    /** Duelning oxirgi kuni tugaganmi (ilova kuni bo'yicha). */
    public static function hasEnded(Battle $battle): bool
    {
        return $battle->end_date->toDateString() < Clock::todayLocal()->toDateString();
    }

    /**
     * Bitta duelni davri tugagan bo'lsa joyida yopadi.
     *
     * Cron kechikkan yoki umuman sozlanmagan bo'lsa ham o'yinchi natijani
     * darhol ko'radi — g'olib ekrani cron'ga bog'liq bo'lib qolmasin.
     */
    public function closeIfDue(Battle $battle): bool
    {
        if ($battle->status !== BattleStatus::Active || ! self::hasEnded($battle)) {
            return false;
        }

        $battle->loadMissing(['challenges', 'participants.user']);
        $this->close($battle);

        return true;
    }

    /**
     * Taslim bo'lish.
     *
     *   Faol duel     — taslim bo'lgan yutqazadi: raqib g'olib; garov bo'lsa
     *                   g'olibning yutug'ini beradi va kelishilgan jazoni bajaradi.
     *   Boshlanmagan  — (taklif yoki kelishuv bosqichi) duel bekor qilinadi.
     */
    public function forfeit(Battle $battle, User $quitter): Battle
    {
        $battle->loadMissing(['challenges', 'participants.user']);

        if ($battle->status === BattleStatus::Active && self::hasEnded($battle)) {
            // Davr tugab bo'lgan — taslim bo'lishga kech, natija hisoblanadi
            $this->close($battle);

            throw new ConflictHttpException('Duel allaqachon tugagan');
        }

        return match ($battle->status) {
            BattleStatus::Active => $this->forfeitActive($battle, $quitter),
            BattleStatus::Pending, BattleStatus::Negotiating => $this->cancel($battle, $quitter),
            default => throw new ConflictHttpException('Duel allaqachon yakunlangan'),
        };
    }

    private function forfeitActive(Battle $battle, User $quitter): Battle
    {
        $winner = $battle->participants->first(fn (BattleParticipant $p) => $p->user_id !== $quitter->id);

        // Raqibsiz faol duel bo'lmasligi kerak — bo'lsa, shunchaki bekor
        if ($winner === null) {
            return $this->cancel($battle, $quitter);
        }

        DB::transaction(function () use ($battle, $quitter, $winner) {
            Completion::approvePendingOnClose($battle->challenges->pluck('id')->all());

            foreach ($battle->participants as $participant) {
                $participant->update([
                    'score' => $this->scoring->forParticipant($battle, $participant->user_id)['score'],
                ]);
            }

            $battle->winner_id = $winner->user_id;
            $battle->forfeited_by = $quitter->id;
            $this->sealHabits($battle, forfeitedBy: $quitter->id);
            $battle->status = BattleStatus::Finished;
            $battle->save();
        });

        $this->announceSafely($battle);

        return $battle->fresh();
    }

    private function cancel(Battle $battle, User $quitter): Battle
    {
        $battle->forceFill([
            'status' => BattleStatus::Cancelled,
            'forfeited_by' => $quitter->id,
            'announced_at' => now(),
        ])->save();

        $title = e($battle->title);
        $name = e($quitter->first_name);
        foreach ($battle->participants as $participant) {
            $user = $participant->user;
            if ($user === null || $user->id === $quitter->id || ! $user->telegram_id) {
                continue;
            }

            $this->notifications->notifyWithApp(
                (int) $user->telegram_id,
                "🚫 <b>{$name}</b> «<b>{$title}</b>» duelini boshlanmasdan bekor qildi.",
                '⚔️ Yangi duel',
                '/new',
            );
        }

        return $battle->fresh();
    }

    /**
     * Natijasi hali yetkazilmagan duellar uchun xabarni qayta yuboradi
     * (Telegram vaqtincha ishlamagan, server tarmoqsiz qolgan va h.k.).
     * 3 kundan eskisi qayta yuborilmaydi — kech kelgan natija chalkashtiradi.
     */
    public function announcePending(): int
    {
        $battles = Battle::with(['challenges', 'participants.user'])
            ->where('status', BattleStatus::Finished->value)
            ->whereNull('announced_at')
            ->where('updated_at', '>=', now()->subDays(3))
            ->get();

        foreach ($battles as $battle) {
            $this->announceSafely($battle);
        }

        return $battles->count();
    }

    /**
     * G'olibni aniqlaydi va duelni yopadi.
     *
     * Ball ATAYLAB shu yerda qayta hisoblanadi: `battle_participants.score`
     * faqat `recomputeScores()` da yangilanadi, shuning uchun unga tayanish
     * bu metodni chaqirilish tartibiga bog'liq qilib qo'yardi.
     */
    private function close(Battle $battle): void
    {
        Completion::approvePendingOnClose($battle->challenges->pluck('id')->all());

        if ($battle->participants->count() === 2) {
            [$a, $b] = [$battle->participants[0], $battle->participants[1]];

            $scoreA = $this->scoring->forParticipant($battle, $a->user_id)['score'];
            $scoreB = $this->scoring->forParticipant($battle, $b->user_id)['score'];

            $result = $this->winnerResolver->decide(
                $scoreA,
                $this->scoring->creditedCount($battle, $a->user_id),
                $scoreB,
                $this->scoring->creditedCount($battle, $b->user_id),
            );

            $battle->winner_id = match (true) {
                $result > 0 => $a->user_id,
                $result < 0 => $b->user_id,
                default => null,
            };

            // Yakuniy ballni muhrlaymiz — arxivda o'zgarmas bo'lib qolsin
            $a->update(['score' => $scoreA]);
            $b->update(['score' => $scoreB]);
        }

        $this->sealHabits($battle);

        $battle->status = BattleStatus::Finished;
        $battle->save();

        $this->announceSafely($battle);
    }

    /**
     * E'lon hech qachon yopishni (va API so'rovini) yiqitmasin. Yetkazilsa
     * `announced_at` qo'yiladi; aks holda cron keyinroq qayta urinadi.
     */
    private function announceSafely(Battle $battle): void
    {
        try {
            if ($this->announce($battle)) {
                $battle->forceFill(['announced_at' => now()])->saveQuietly();
            }
        } catch (\Throwable $e) {
            Log::error('battle.announce failed', ['battle' => $battle->id, 'error' => $e->getMessage()]);
        }
    }

    /**
     * Odat progressi va jazo holatini muhrlaydi (SPEC §17).
     *
     * Jazo faqat garovli duelda — garovsiz duelda kelishilgan jazo yo'q,
     * shuning uchun `penalized` null qoladi.
     */
    private function sealHabits(Battle $battle, ?int $forfeitedBy = null): void
    {
        $rule = $this->stakes->rule($battle);
        $withStakes = $battle->hasStakes();

        foreach ($battle->participants as $participant) {
            ['done' => $done, 'expected' => $expected] = $this->scoring->habitProgress($battle, $participant->user_id);

            $participant->update([
                'habits_done' => $done,
                'habits_expected' => $expected,
                'penalized' => match (true) {
                    ! $withStakes => null,
                    // Taslim bo'lgan jazoni bajaradi; g'olib undan ozod
                    $forfeitedBy !== null => $participant->user_id === $forfeitedBy,
                    default => $rule->isPenalized($done, $expected),
                },
            ]);
        }
    }

    /**
     * Natijani ikkala o'yinchiga e'lon qiladi — har kimga o'z nuqtai nazaridan:
     * kim yutdi, ENDI SEN NIMA QILASAN, senga nima qilinadi (SPEC §17).
     * Tugma natija sahifasini ochadi — va'da isbotini o'sha yerda yuklaydi.
     */
    private function announce(Battle $battle): bool
    {
        $delivered = true;
        $battle->loadMissing('participants.user');
        $title = e($battle->title);
        $obligations = $this->obligations->obligations($battle);

        $winner = $battle->winner_id !== null
            ? $battle->participants->firstWhere('user_id', $battle->winner_id)?->user
            : null;

        foreach ($battle->participants as $participant) {
            $user = $participant->user;
            if ($user === null || ! $user->telegram_id) {
                continue;
            }

            $quitter = $battle->forfeited_by !== null
                ? $battle->participants->firstWhere('user_id', $battle->forfeited_by)?->user
                : null;

            $text = match (true) {
                $quitter !== null && $quitter->id === $user->id => "🏳️ <b>{$title}</b> — sen taslim bo'lding.\nG'olib: <b>".e($winner?->first_name ?? '?').'</b>',
                $quitter !== null => "🏆 <b>{$title}</b> — SEN YUTDING!\n<b>".e($quitter->first_name)."</b> taslim bo'ldi 🏳️",
                $winner === null => "🤝 <b>{$title}</b> — DURANG!\nIkkalangiz teng kuchli chiqdingiz 💪",
                $winner->id === $user->id => "🏆 <b>{$title}</b> — SEN YUTDING!\nTabriklaymiz 🔥",
                default => "😔 <b>{$title}</b> — bu safar yutqazding.\nG'olib: <b>".e($winner->first_name).'</b>. Keyingisida albatta! 💪',
            };
            $text .= $this->scoreLine($battle, $user->id);

            $mine = array_filter($obligations, fn (array $o) => $o['debtor']->id === $user->id);
            $toMe = array_filter($obligations, fn (array $o) => $o['creditor']?->id === $user->id);
            $text .= $this->owedLines($battle, $participant, $mine, $toMe);

            [$button, $hint] = match (true) {
                $mine !== [] => ['📸 Isbot yuklash', "\n\n📸 Bajarganingda rasm yoki video yukla — tarixda qoladi, keyin birga eslaysizlar."],
                $toMe !== [] => ['🏁 Natijani ko\'rish', "\n\nU bajarganda isbotini shu yerda ko'rasan 👀"],
                default => ['🏁 Natijani ko\'rish', ''],
            };

            $delivered = $this->notifications->notifyWithApp((int) $user->telegram_id, $text.$hint, $button, "/battle/{$battle->id}")
                && $delivered;
        }

        return $delivered;
    }

    /** "Hisob: sen 12 — 9 Ali" — har kimga o'z tomonidan. */
    private function scoreLine(Battle $battle, int $meId): string
    {
        $me = $battle->participants->firstWhere('user_id', $meId);
        $rival = $battle->participants->first(fn (BattleParticipant $p) => $p->user_id !== $meId);
        if ($me === null || $rival === null) {
            return '';
        }

        $fmt = fn (float $v): string => rtrim(rtrim(number_format($v, 1, '.', ''), '0'), '.');

        return "\n📊 Hisob: sen <b>".$fmt((float) $me->score).'</b> — <b>'.$fmt((float) $rival->score).'</b> '
            .e($rival->user?->first_name ?? '');
    }

    /**
     * "Endi nima bo'ladi" bo'limi: o'zing bajaradiganlar, senga bajariladiganlar
     * va jazo holati.
     *
     * @param  array<array{kind: StakeKind, debtor: User, creditor: ?User, text: string}>  $mine
     * @param  array<array{kind: StakeKind, debtor: User, creditor: ?User, text: string}>  $toMe
     */
    private function owedLines(Battle $battle, BattleParticipant $me, array $mine, array $toMe): string
    {
        $lines = [];

        foreach ($toMe as $o) {
            $lines[] = '🎁 '.e($o['debtor']->first_name).' senga: <b>'.e($o['text']).'</b>';
        }

        foreach ($mine as $o) {
            $lines[] = $o['kind'] === StakeKind::Prize
                ? '🤝 Sen '.e($o['creditor']?->first_name ?? '?').' uchun: <b>'.e($o['text']).'</b>'
                : '⚡ Jazo — sen bajarasan: <b>'.e($o['text']).'</b>'
                    .($battle->forfeited_by === $me->user_id
                        ? "\n     (taslim bo'lgani uchun)"
                        : "\n     (odatlarning {$me->habits_done}/{$me->habits_expected} tasi — {$battle->penalty_threshold}% yoki kam)");
        }

        // Jazodan qutulganini ham aytamiz — bu ham natija
        if ($me->penalized === false && $this->stakes->chosenText($battle, StakeKind::Penalty) !== null) {
            $lines[] = "🛡 Jazodan qutulding: {$me->habits_done}/{$me->habits_expected} bajarildi";
        }

        return $lines === [] ? '' : "\n\n<b>Endi nima bo'ladi:</b>\n".implode("\n", $lines);
    }

    public function runDailyClose(): void
    {
        $this->markMissed();
        $this->recomputeScores();
        $this->finishDue();
        $this->announcePending();
    }
}
