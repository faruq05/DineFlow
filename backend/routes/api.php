<?php

use App\Http\Middleware\SetTenantFromUser;
use App\Modules\Auth\Http\AuthController;
use App\Modules\Menu\Http\MenuController;
use App\Http\Middleware\ResolveTableFromToken;
use App\Modules\Ordering\Http\DinerController;
use App\Modules\Ordering\Http\StaffOrderController;
use App\Modules\Tenancy\Http\SettingsController;
use App\Modules\QRManagement\Http\TableController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    Route::post('auth/signup', [AuthController::class, 'signup'])->middleware('throttle:10,1,auth');
    Route::post('auth/login', [AuthController::class, 'login'])->middleware('throttle:10,1,auth');

    // Diner (public): the QR token resolves tenant and table.
    Route::prefix('t/{token}')->middleware(['throttle:600,1,diner', ResolveTableFromToken::class])->group(function () {
        Route::get('/', [DinerController::class, 'show']);
        Route::get('menu', [DinerController::class, 'menu']);
        Route::post('quote', [DinerController::class, 'quote']);
        Route::post('otp', [DinerController::class, 'sendOtp'])->middleware('throttle:20,1,otp');
        Route::post('otp/verify', [DinerController::class, 'verifyOtp'])->middleware('throttle:30,1,otp-verify');
        Route::post('orders', [DinerController::class, 'placeOrder']);
        Route::get('orders/{order}', [DinerController::class, 'track']);
    });

    Route::middleware('auth:sanctum')->group(function () {
        Route::post('auth/logout', [AuthController::class, 'logout']);
        Route::get('me', [AuthController::class, 'me']);

        // Dashboard: tenant comes from the authenticated user only.
        Route::middleware(SetTenantFromUser::class)->prefix('dashboard')->group(function () {
            Route::get('restaurant', [AuthController::class, 'restaurant']);
            Route::get('orders', [StaffOrderController::class, 'index']);
            Route::patch('orders/{order}/status', [StaffOrderController::class, 'updateStatus']);
            Route::get('settings', [SettingsController::class, 'show']);

            Route::get('menu', [MenuController::class, 'index']);

            Route::get('tables', [TableController::class, 'index']);

            Route::middleware('role:owner')->group(function () {
                Route::patch('settings', [SettingsController::class, 'update']);
                Route::post('tables', [TableController::class, 'store']);
                Route::post('tables/{table}/qr', [TableController::class, 'issueQr']);
                Route::delete('tables/{table}/qr', [TableController::class, 'revokeQr']);
                Route::post('menu/categories', [MenuController::class, 'storeCategory']);
                Route::patch('menu/categories/{category}', [MenuController::class, 'updateCategory']);
                Route::delete('menu/categories/{category}', [MenuController::class, 'destroyCategory']);
                Route::post('menu/items', [MenuController::class, 'storeItem']);
                Route::post('menu/items/{item}', [MenuController::class, 'updateItem']); // POST for multipart uploads
                Route::delete('menu/items/{item}', [MenuController::class, 'destroyItem']);
            });
        });
    });
});
