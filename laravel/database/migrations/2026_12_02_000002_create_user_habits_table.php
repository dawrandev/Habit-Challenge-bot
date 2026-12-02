<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/*
 * Foydalanuvchining saqlangan odatlari — yangi duel yaratishda qayta yozmasdan
 * tanlash uchun. Odat duelda ishlatilganda avtomatik saqlanadi/yangilanadi.
 *
 * `key` — takrorlanmaslik kaliti: nom bo'yicha (kichik harf), nomsiz shablon
 * odatlarda 'tpl:<template_key>'.
 *
 * Backfill: mavjud duellardagi (qabul qilingan) odatlar ikkala ishtirokchiga
 * ham saqlanadi — foydalanuvchi deploy'dan keyin darhol ro'yxatni ko'radi.
 * Faqat qo'shadi, hech narsani o'zgartirmaydi.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('user_habits', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('key', 140);
            $table->string('template_key', 40)->nullable();
            $table->string('name', 120)->default('');
            $table->string('description', 200)->nullable();
            $table->string('icon', 16)->default('🎯');
            $table->string('cadence', 16)->default('daily');
            $table->json('weekdays')->nullable();
            $table->string('proof_type', 16)->default('camera');
            $table->string('remind_at', 5)->nullable();
            $table->timestamp('last_used_at')->nullable();
            $table->timestamps();

            $table->unique(['user_id', 'key']);
        });

        $this->backfill();
    }

    private function backfill(): void
    {
        $rows = DB::table('challenges')
            ->join('battle_participants', 'battle_participants.battle_id', '=', 'challenges.battle_id')
            ->whereNotNull('challenges.battle_id')
            ->where('challenges.pending', false)
            ->orderBy('challenges.id')
            ->select([
                'battle_participants.user_id', 'challenges.template_key', 'challenges.name',
                'challenges.description', 'challenges.icon', 'challenges.cadence',
                'challenges.weekdays', 'challenges.proof_type', 'challenges.remind_at',
                'challenges.created_at',
            ])
            ->get();

        $seen = [];
        foreach ($rows as $row) {
            $name = trim((string) $row->name);
            $key = $name !== '' ? mb_strtolower($name) : ($row->template_key ? 'tpl:'.$row->template_key : null);
            if ($key === null) {
                continue;
            }
            $key = mb_substr($key, 0, 140);

            // Keyingisi (yangirog'i) eskisini bosib o'tadi
            $seen[$row->user_id.'|'.$key] = [
                'user_id' => $row->user_id,
                'key' => $key,
                'template_key' => $row->template_key,
                'name' => $name,
                'description' => $row->description,
                'icon' => $row->icon ?: '🎯',
                'cadence' => $row->cadence ?: 'daily',
                'weekdays' => $row->weekdays ?? '[]',
                'proof_type' => $row->proof_type ?: 'camera',
                'remind_at' => $row->remind_at,
                'last_used_at' => $row->created_at,
                'created_at' => now(),
                'updated_at' => now(),
            ];
        }

        foreach (array_chunk(array_values($seen), 200) as $chunk) {
            DB::table('user_habits')->insertOrIgnore($chunk);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('user_habits');
    }
};
