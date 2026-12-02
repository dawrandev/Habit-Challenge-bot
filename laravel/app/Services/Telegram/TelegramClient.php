<?php

declare(strict_types=1);

namespace App\Services\Telegram;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Telegram Bot API bilan past darajali ishlash (HTTP).
 */
class TelegramClient
{
    private string $token;

    private string $base;

    public function __construct()
    {
        $this->token = (string) config('telegram.bot_token');
        $this->base = rtrim((string) config('telegram.api_base'), '/');
    }

    public function enabled(): bool
    {
        return $this->token !== '';
    }

    private function method(string $name): string
    {
        return "{$this->base}/bot{$this->token}/{$name}";
    }

    /**
     * @return bool yetkazildimi (yoki qayta urinishning ma'nosi yo'qmi — bot
     *              bloklangan va h.k.). false — vaqtincha xato, keyin qayta urinsa bo'ladi.
     */
    public function sendMessage(int|string $chatId, string $text): bool
    {
        return $this->deliver($chatId, $text);
    }

    /**
     * sendMessage — xatolarni JIM yutmaydi.
     *
     * Avval Telegram 4xx javob qaytarsa ham hech narsa yozilmasdi va xabar
     * izsiz yo'qolardi (masalan, ismdagi "<" HTML'ni buzganda). Endi:
     *   - har qanday muvaffaqiyatsizlik log'ga yoziladi;
     *   - HTML parse xatosida xabar oddiy matn sifatida qayta yuboriladi.
     *
     * @param  array<string, mixed>|null  $replyMarkup
     */
    private function deliver(int|string $chatId, string $text, ?array $replyMarkup = null): bool
    {
        if (! $this->enabled()) {
            return true;
        }

        $payload = ['chat_id' => $chatId, 'text' => $text, 'parse_mode' => 'HTML'];
        if ($replyMarkup !== null) {
            $payload['reply_markup'] = $replyMarkup;
        }

        try {
            $response = Http::asJson()->timeout(15)->post($this->method('sendMessage'), $payload);

            if ($response->successful()) {
                return true;
            }

            $description = (string) $response->json('description', '');

            if ($response->status() === 400 && str_contains($description, "can't parse entities")) {
                unset($payload['parse_mode']);
                // Faqat Telegram teglari olinadi — "<3" kabi matn saqlansin
                $plain = (string) preg_replace('#</?(b|strong|i|em|u|ins|s|strike|del|code|pre|tg-spoiler|blockquote|a)(\s[^>]*)?>#i', '', $text);
                $payload['text'] = html_entity_decode($plain, ENT_QUOTES | ENT_HTML5);
                $retry = Http::asJson()->timeout(15)->post($this->method('sendMessage'), $payload);
                if ($retry->successful()) {
                    return true;
                }
                $description = (string) $retry->json('description', $description);
            }

            Log::warning('telegram.sendMessage rejected', [
                'chat_id' => $chatId,
                'status' => $response->status(),
                'description' => $description,
            ]);

            // 429 va 5xx — vaqtincha; 4xx (bloklangan, chat yo'q) — qayta urinish befoyda
            return $response->status() !== 429 && $response->status() < 500;
        } catch (\Throwable $e) {
            $this->logFailure('sendMessage', $e);

            return false;
        }
    }

    /**
     * Rasmni yuboradi, natijani (photo massivini) qaytaradi — SPEC §10.
     *
     * @return array<string, mixed>
     */
    public function sendPhoto(int|string $chatId, string $contents, string $filename = 'proof.jpg'): array
    {
        $response = Http::attach('photo', $contents, $filename)
            ->post($this->method('sendPhoto'), ['chat_id' => $chatId]);

        return (array) $response->json('result', []);
    }

    /**
     * Videoni yuboradi, natijani qaytaradi (va'da isboti — SPEC §17).
     * Telegram mp4 bo'lmagan formatni hujjat sifatida saqlashi mumkin —
     * chaqiruvchi `video` ham, `document` ham bo'lishini kutsin.
     *
     * @return array<string, mixed>
     */
    public function sendVideo(int|string $chatId, string $contents, string $filename = 'proof.mp4'): array
    {
        $response = Http::timeout(120)
            ->attach('video', $contents, $filename)
            ->post($this->method('sendVideo'), ['chat_id' => $chatId, 'supports_streaming' => 'true']);

        return (array) $response->json('result', []);
    }

    /**
     * WebApp tugmasi bilan xabar (bot /start) — SPEC §2, §14.
     */
    public function sendWebApp(int|string $chatId, string $text, string $buttonText, string $url): bool
    {
        // Eslatmalar ham shu yo'ldan ketadi — tarmoq uzilishi cron'ni yiqitmasin
        return $this->deliver($chatId, $text, [
            'inline_keyboard' => [[
                ['text' => $buttonText, 'web_app' => ['url' => $url]],
            ]],
        ]);
    }

    public function getFilePath(string $fileId): ?string
    {
        try {
            return Http::get($this->method('getFile'), ['file_id' => $fileId])
                ->json('result.file_path');
        } catch (\Throwable $e) {
            $this->logFailure('getFile', $e);

            return null;
        }
    }

    public function downloadFile(string $filePath): string
    {
        return Http::get("{$this->base}/file/bot{$this->token}/{$filePath}")->body();
    }

    public function setWebhook(string $url, string $secret = ''): array
    {
        $payload = ['url' => $url, 'drop_pending_updates' => true];
        if ($secret !== '') {
            $payload['secret_token'] = $secret;
        }

        return $this->call(fn () => Http::asJson()->post($this->method('setWebhook'), $payload)->json(), 'setWebhook');
    }

    public function getMe(): array
    {
        return $this->call(fn () => Http::get($this->method('getMe'))->json(), 'getMe');
    }

    /**
     * Webhook holati — diagnostika uchun (battle:doctor).
     *
     * @return array<string, mixed>
     */
    public function getWebhookInfo(): array
    {
        $result = $this->call(
            fn () => ['ok' => true, 'result' => Http::get($this->method('getWebhookInfo'))->json('result', [])],
            'getWebhookInfo',
        );

        return (array) ($result['result'] ?? []);
    }

    /**
     * Doimiy menyu tugmasi (input yonida) — Mini App'ni ochadi.
     */
    public function setMenuButton(string $text, string $url): array
    {
        return $this->call(fn () => Http::asJson()->post($this->method('setChatMenuButton'), [
            'menu_button' => [
                'type' => 'web_app',
                'text' => $text,
                'web_app' => ['url' => $url],
            ],
        ])->json(), 'setChatMenuButton');
    }

    /**
     * Telegram chaqiruvini xavfsiz bajaradi.
     *
     * Tarmoq uzilishi ISTISNO EMAS, kutilgan holat: server DNS'siz qolishi
     * mumkin. Diagnostika buyrug'i shunday paytda muammoni XABAR QILISHI
     * kerak, qulab tushmasligi.
     *
     * @param  callable(): mixed  $request
     * @return array<string, mixed>
     */
    private function call(callable $request, string $method): array
    {
        try {
            return (array) $request();
        } catch (\Throwable $e) {
            $this->logFailure($method, $e);

            return ['ok' => false, 'error' => $this->safeMessage($e)];
        }
    }

    private function logFailure(string $method, \Throwable $e): void
    {
        Log::warning("telegram.{$method} failed", ['error' => $this->safeMessage($e)]);
    }

    /**
     * Xato matnidan bot TOKENINI olib tashlaydi.
     *
     * Guzzle xatosi to'liq URL'ni qaytaradi, unda esa token bor — u log'ga
     * yoki ekranga tushsa oshkor bo'ladi.
     */
    private function safeMessage(\Throwable $e): string
    {
        $message = $e->getMessage();

        if ($this->token !== '') {
            $message = str_replace($this->token, '***', $message);
        }

        return preg_replace('/bot\d+:[A-Za-z0-9_-]+/', 'bot***', $message) ?? 'xato';
    }
}
