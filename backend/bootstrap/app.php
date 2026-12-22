<?php

use App\Http\Middleware\EnsurePlatformAdmin;
use App\Http\Middleware\EnsurePlatformPermission;
use App\Http\Middleware\EnsureRole;
use App\Http\Middleware\VerifyInternalAi;
use App\Modules\Assistant\Http\InternalToolController;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Route;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
        then: function () {
            // Internal routes for the AI service. Signed requests only; the public nginx does not serve /internal.
            Route::middleware(VerifyInternalAi::class)->prefix('internal/ai')->group(function () {
                Route::post('tools/{name}', [InternalToolController::class, 'run']);
            });
        },
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias([
            'role' => EnsureRole::class,
            'platform' => EnsurePlatformAdmin::class,
            'platform.can' => EnsurePlatformPermission::class,
        ]);
        // This is an API: a guest gets 401, never a redirect to a sign-in page that does not exist.
        $middleware->redirectGuestsTo(fn () => null);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        // Count server errors for the monitoring page. Only the number is kept, never the message.
        $exceptions->report(function (Throwable $e): void {
            rescue(function (): void {
                $key = 'dineflow:errors:'.now()->toDateString();
                Cache::add($key, 0, now()->addDays(3));
                Cache::increment($key);
            }, null, false);
        });
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
