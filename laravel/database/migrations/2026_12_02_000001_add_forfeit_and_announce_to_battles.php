<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/*
 * Duel yakuni ishonchliligi va taslim bo'lish.
 *
 *   announced_at  — natija xabari ikkala o'yinchiga yetkazilgan payt. NULL
 *                   bo'lsa cron qayta urinadi (Telegram vaqtincha ishlamasa
 *                   natija xabari yo'qolib qolmasin).
 *   forfeited_by  — kim taslim bo'ldi. Duel oddiy `finished` holatida qoladi
 *                   (natija, va'dalar, statistika o'sha yo'ldan ketadi), bu
 *                   ustun faqat "qanday tugagan"ini aytadi.
 *
 * ADDITIVE: mavjud tugagan duellar "e'lon qilingan" deb belgilanadi — aks
 * holda deploy'dan keyin eski natijalar qaytadan yuborilib ketardi.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('battles', function (Blueprint $table) {
            $table->timestamp('announced_at')->nullable()->after('winner_id');
            $table->foreignId('forfeited_by')->nullable()->after('announced_at')
                ->constrained('users')->nullOnDelete();
        });

        DB::table('battles')
            ->whereIn('status', ['finished', 'cancelled', 'forfeit'])
            ->update(['announced_at' => DB::raw('updated_at')]);
    }

    public function down(): void
    {
        Schema::table('battles', function (Blueprint $table) {
            $table->dropConstrainedForeignId('forfeited_by');
            $table->dropColumn('announced_at');
        });
    }
};
