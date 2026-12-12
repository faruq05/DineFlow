<?php

use App\Modules\Auth\Http\AuthController;
use App\Http\Middleware\SetTenantFromUser;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    Route::post('auth/signup', [AuthController::class, 'signup'])->middleware('throttle:10,1');
    Route::post('auth/login', [AuthController::class, 'login'])->middleware('throttle:10,1');

    Route::middleware('auth:sanctum')->group(function () {
        Route::post('auth/logout', [AuthController::class, 'logout']);
        Route::get('me', [AuthController::class, 'me']);

        // Dashboard routes: tenant comes from the authenticated user only.
        Route::middleware(SetTenantFromUser::class)->prefix('dashboard')->group(function () {
            Route::get('restaurant', [AuthController::class, 'restaurant']);
        });
    });
});
