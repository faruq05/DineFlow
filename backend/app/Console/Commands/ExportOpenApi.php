<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\Route as Routes;

/** Writes the list of API endpoints as OpenAPI: php artisan dineflow:openapi > ../docs/openapi.json */
class ExportOpenApi extends Command
{
    protected $signature = 'dineflow:openapi';

    protected $description = 'Print the API endpoints as an OpenAPI document';

    public function handle(): int
    {
        $this->line(json_encode($this->document(), JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));

        return self::SUCCESS;
    }

    /** @return array<string, mixed> */
    public function document(): array
    {
        $paths = [];
        foreach (Routes::getRoutes()->getRoutes() as $route) {
            if (! str_starts_with($route->uri(), 'api/v1')) {
                continue;
            }
            foreach (array_diff($route->methods(), ['HEAD']) as $method) {
                $paths['/'.$route->uri()][strtolower($method)] = $this->operation($route, $method);
            }
        }
        ksort($paths);

        return [
            'openapi' => '3.1.0',
            'info' => ['title' => 'DineFlow API', 'version' => 'v1', 'description' => 'Endpoints and who may call them. Request and response bodies are described in API.md.'],
            'components' => ['securitySchemes' => ['staffToken' => ['type' => 'http', 'scheme' => 'bearer']]],
            'paths' => $paths,
        ];
    }

    /** @return array<string, mixed> */
    private function operation(Route $route, string $method): array
    {
        $middleware = $route->gatherMiddleware();
        preg_match_all('/\{(\w+)\}/', $route->uri(), $names);
        $roles = collect($middleware)->filter(fn ($m) => is_string($m) && str_starts_with($m, 'role:'))->map(fn ($m) => substr($m, 5))->last();

        return array_filter([
            'operationId' => strtolower($method).'_'.preg_replace('/\W+/', '_', substr($route->uri(), 7)),
            'summary' => str_replace('App\\', '', class_basename($route->getActionName())),
            'security' => in_array('auth:sanctum', $middleware, true) ? [['staffToken' => []]] : null,
            'x-roles' => $roles ? explode(',', $roles) : null,
            'parameters' => array_map(fn ($n) => ['name' => $n, 'in' => 'path', 'required' => true, 'schema' => ['type' => 'string']], $names[1]),
            'responses' => ['200' => ['description' => 'OK']],
        ]);
    }
}
