<?php

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Schema;

arch('env() is only read in config files')
    ->expect('env')->not->toBeUsedIn(['App', 'Database']);

arch('no debugging calls are left in the code')
    ->expect(['dd', 'dump', 'ray', 'var_dump'])->not->toBeUsed();

arch('outgoing HTTP stays inside provider adapters')
    ->expect('Illuminate\Support\Facades\Http')->not->toBeUsedIn('App\Modules');

it('scopes every model of a tenant table to its tenant', function () {
    $unscoped = [];
    foreach (glob(app_path('Modules/*/Models/*.php')) as $file) {
        $class = 'App\\'.str_replace(['/', '.php'], ['\\', ''], substr(str_replace('\\', '/', $file), strlen(str_replace('\\', '/', app_path())) + 1));
        $model = new $class;
        if ($model instanceof Model && Schema::hasColumn($model->getTable(), 'tenant_id')
            && ! in_array(BelongsToTenant::class, class_uses_recursive($class), true)) {
            $unscoped[] = $class;
        }
    }
    expect($unscoped)->toBe([]);
});
