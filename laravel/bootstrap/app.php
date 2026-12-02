<?php

use App\Console\Commands\AutoApproveCommand;
use App\Console\Commands\CloseDayCommand;
use App\Console\Commands\RemindCommand;
use App\Http\Middleware\AuthenticateTelegram;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        apiPrefix: 'api',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias([
            'tg.auth' => AuthenticateTelegram::class,
        ]);
    })
    ->withSchedule(function (Schedule $schedule): void {
        // Yopish ilova kuni almashgandan KEYIN yugurishi SHART (kun
        // `day_start_hour` da almashadi — App\Support\Clock). Har soatning
        // 5-daqiqasida yuguradi: kun almashgach 5 daqiqada duel yopiladi va
        // natija yuboriladi; bitta yugurish o'tib ketsa ham keyingisi tutadi,
        // yetkazilmagan natija xabarlari ham qayta yuboriladi. Hammasi
        // idempotent — qayta yugurish hech narsani ikki marta qilmaydi.
        $schedule->command(CloseDayCommand::class)
            ->hourlyAt(5)
            ->withoutOverlapping();

        // Har soatda — 24s o'tgan tekshiruvlarni auto-tasdiq (SPEC §11)
        $schedule->command(AutoApproveCommand::class)->hourly();

        // Eslatmalar (SPEC §18) — har daqiqa; takror yuborishdan reminder_logs saqlaydi
        $schedule->command(RemindCommand::class)->everyMinute()->withoutOverlapping();
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
