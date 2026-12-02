<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Enums\BattleStatus;
use App\Http\Controllers\Controller;
use App\Models\Battle;
use App\Models\Quest;
use App\Models\User;
use App\Services\Telegram\TelegramClient;
use Illuminate\Http\Request;

/**
 * Telegram bot webhook — /start ga WebApp tugmasi bilan javob (SPEC §14).
 * (Laravel/PHP'da bot polling emas, webhook — domen+SSL bo'lgach ishlaydi.)
 *
 * Taklif havolasidan kelganda (start=battle_<token> / quest_<token>) javob
 * shaxsiy: KIM, QAYSI duelga chaqirayotgani aytiladi — avval hamma bir xil
 * umumiy matn olardi va nima uchun kelganini tushunmasdi.
 */
class WebhookController extends Controller
{
    public function __construct(private readonly TelegramClient $client) {}

    public function handle(Request $request)
    {
        // Secret token tekshiruvi (BotFather setWebhook secret_token)
        $secret = (string) config('telegram.webhook_secret');
        if ($secret !== '' && $request->header('X-Telegram-Bot-Api-Secret-Token') !== $secret) {
            abort(403);
        }

        $message = $request->input('message');
        $text = $message['text'] ?? '';
        $chatId = $message['chat']['id'] ?? null;

        if ($chatId !== null && str_starts_with((string) $text, '/start')) {
            $param = trim(str_replace('/start', '', (string) $text));
            $url = (string) config('telegram.webapp_url');
            if ($param !== '') {
                $url .= '?tgWebAppStartParam='.urlencode($param);
            }

            [$reply, $button] = $this->inviteReply($param) ?? [
                "<b>HabitClash</b> — odat dueli.\nDo'stingni chaqir, har kuni isbot yubor, "
                    ."bir-biringni tekshir, g'olib bo'l! 🔥",
                '⚔️ Ochish',
            ];

            $this->client->sendWebApp($chatId, $reply, $button, $url);
        }

        return response()->json(['ok' => true]);
    }

    /**
     * @return array{0: string, 1: string}|null
     */
    private function inviteReply(string $param): ?array
    {
        try {
            if (str_starts_with($param, 'battle_')) {
                $battle = Battle::with('challenges')->where('invite_token', substr($param, 7))->first();
                if ($battle === null) {
                    return null;
                }
                if ($battle->status !== BattleStatus::Pending) {
                    return ["Bu duel taklifi endi ochiq emas 🙁\nO'zing yangi duel boshlashing mumkin 👇", '⚔️ Ochish'];
                }

                $from = e(User::find($battle->created_by)?->first_name ?? "Do'sting");
                $habits = $battle->challenges->where('pending', false)
                    ->map(fn ($c) => $c->icon.' '.e($c->label()))
                    ->take(5)
                    ->implode("\n");
                $days = (int) $battle->start_date->diffInDays($battle->end_date) + 1;

                return [
                    "⚔️ <b>{$from}</b> seni odat dueliga chaqiryapti!\n\n"
                        .'<b>'.e($battle->title)."</b> · {$days} kun\n{$habits}\n\n"
                        .'Har kuni isbot yuborasizlar, bir-biringizni tekshirasizlar. Qabul qilasanmi? 👇',
                    "⚔️ Taklifni ko'rish",
                ];
            }

            if (str_starts_with($param, 'quest_')) {
                $quest = Quest::with('owner')->where('invite_token', substr($param, 6))->first();
                if ($quest === null) {
                    return null;
                }

                $from = e($quest->owner?->first_name ?? "Do'sting");

                return [
                    "👁 <b>{$from}</b> seni o'z missiyasiga GUVOH bo'lishga chaqiryapti!\n\n"
                        .'<b>'.e($quest->title)."</b>\n\nU odatlarini bajaradi — sen isbotlarini tekshirasan. 👇",
                    "👁 Taklifni ko'rish",
                ];
            }
        } catch (\Throwable) {
            // Shaxsiy matn chiqmasa ham /start javobsiz qolmasin
        }

        return null;
    }
}
