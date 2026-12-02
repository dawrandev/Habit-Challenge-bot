<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\Cadence;
use App\Enums\ProofType;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Foydalanuvchining saqlangan odati — yangi duelda qayta yozmasdan tanlanadi.
 *
 * @property int $id
 * @property int $user_id
 * @property string $key
 * @property string|null $template_key
 * @property string $name
 * @property string|null $description
 * @property string $icon
 * @property Cadence $cadence
 * @property array<int>|null $weekdays
 * @property ProofType $proof_type
 * @property string|null $remind_at
 * @property Carbon|null $last_used_at
 */
class UserHabit extends Model
{
    protected $fillable = [
        'user_id', 'key', 'template_key', 'name', 'description', 'icon',
        'cadence', 'weekdays', 'proof_type', 'remind_at', 'last_used_at',
    ];

    protected $hidden = ['key', 'user_id'];

    protected function casts(): array
    {
        return [
            'cadence' => Cadence::class,
            'weekdays' => 'array',
            'proof_type' => ProofType::class,
            'last_used_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
