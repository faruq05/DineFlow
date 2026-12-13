<?php

use App\Console\Commands\ExportOpenApi;

// The docs folder sits beside backend/, so this runs in CI and host checkouts, not inside the container.
it('keeps docs/openapi.json in step with the routes', function () {
    $documented = json_decode((string) file_get_contents(base_path('../docs/openapi.json')), true);
    expect($documented)->toEqual(app(ExportOpenApi::class)->document());
})->skip(fn () => ! file_exists(__DIR__.'/../../../docs/openapi.json'), 'docs folder not mounted');
