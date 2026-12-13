<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use RuntimeException;

abstract class TestCase extends BaseTestCase
{
    /**
     * Force the test database. Container env vars (from .env) beat phpunit.xml,
     * so the test DB is set here. RefreshDatabase runs migrate:fresh, so refuse
     * anything that is not a *_test database to protect the dev database.
     */
    public function createApplication()
    {
        $app = parent::createApplication();

        $name = (string) env('DB_TEST_DATABASE', 'dineflow_test');
        if (! str_ends_with($name, '_test')) {
            throw new RuntimeException("Refusing to run tests against non-test database [$name].");
        }
        $app['config']->set('database.connections.pgsql.database', $name);
        // Rate limits must not persist in Redis between test runs.
        $app['config']->set('cache.default', 'array');

        return $app;
    }

    /**
     * Each HTTP request in production gets a fresh container. The test client reuses one,
     * so reset the cached auth user and scoped instances (e.g. TenantContext) before every request.
     */
    public function call($method, $uri, $parameters = [], $cookies = [], $files = [], $server = [], $content = null)
    {
        $this->app['auth']->forgetGuards();
        $this->app->forgetScopedInstances();
        // Controllers are cached on their route, and would keep the old TenantContext.
        foreach ($this->app['router']->getRoutes() as $route) {
            $route->flushController();
        }

        return parent::call($method, $uri, $parameters, $cookies, $files, $server, $content);
    }
}
