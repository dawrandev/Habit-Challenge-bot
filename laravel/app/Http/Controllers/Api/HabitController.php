<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\UserHabitService;
use Illuminate\Http\Request;

/**
 * Saqlangan odatlar — yangi duel yaratishda tanlash uchun.
 */
class HabitController extends Controller
{
    public function __construct(private readonly UserHabitService $habits) {}

    public function index(Request $request)
    {
        return $this->habits->listFor($request->user());
    }

    public function destroy(Request $request, string $habit)
    {
        $this->habits->delete($request->user(), (int) $habit);

        return ['ok' => true];
    }
}
