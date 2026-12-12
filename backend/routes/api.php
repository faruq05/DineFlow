<?php

use App\Http\Middleware\SetTenantFromUser;
use App\Modules\Auth\Http\AuthController;
use App\Modules\Menu\Http\MenuController;
use App\Modules\QRManagement\Http\PublicTableController;
use App\Modules\QRManagement\Http\TableController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    Route::post('auth/signup', [AuthController::class, 'signup'])->middleware('throttle:10,1');
    Route::post('auth/login', [AuthController::class, 'login'])->middleware('throttle:10,1');

    Route::get('t/{token}', [PublicTableController::class, 'show'])->middleware('throttle:60,1');

    Route::middleware('auth:sanctum')->group(function () {
        Route::post('auth/logout', [AuthController::class, 'logout']);
        Route::get('me', [AuthController::class, 'me']);

        // Dashboard: tenant comes from the authenticated user only.
        Route::middleware(SetTenantFromUser::class)->prefix('dashboard')->group(function () {
            Route::get('restaurant', [AuthController::class, 'restaurant']);

            Route::get('menu', [MenuController::class, 'index']);

            Route::get('tables', [TableController::class, 'index']);

            Route::middleware('role:owner')->group(function () {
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
