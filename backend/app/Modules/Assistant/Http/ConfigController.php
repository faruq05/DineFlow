<?php

namespace App\Modules\Assistant\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Assistant\Models\AssistantConfig;
use App\Modules\Assistant\Models\AssistantConfigVersion;
use App\Modules\Assistant\Settings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Owner only: draft, publish, history and restore of the AI waiter's settings. */
class ConfigController extends Controller
{
    public function show(): JsonResponse
    {
        $row = AssistantConfig::query()->first();
        ['config' => $published, 'version' => $version] = Settings::published();

        return response()->json([
            'published' => $published,
            'published_version' => $version,
            'draft' => $row?->draft === null ? null : Settings::fill($row->draft),
            'defaults' => Settings::DEFAULTS,
            'presets' => Settings::PRESETS,
            'options' => Settings::OPTIONS,
            'instructions_max' => Settings::INSTRUCTIONS_MAX,
        ]);
    }

    public function saveDraft(Request $request): JsonResponse
    {
        $data = $request->validate(Settings::rules());
        $row = AssistantConfig::query()->first() ?? new AssistantConfig;
        $row->draft = Settings::fill($data);
        $row->draft_updated_by = $request->user()->id;
        $row->save();

        return $this->show();
    }

    public function discardDraft(): JsonResponse
    {
        AssistantConfig::query()->first()?->update(['draft' => null]);

        return $this->show();
    }

    public function publish(Request $request): JsonResponse
    {
        DB::transaction(function () use ($request) {
            $row = AssistantConfig::query()->lockForUpdate()->first();
            abort_if($row?->draft === null, 422, 'There is no draft to publish.');
            $version = AssistantConfigVersion::create([
                'version' => (int) AssistantConfigVersion::query()->max('version') + 1,
                'config' => Settings::fill($row->draft),
                'published_by' => $request->user()->id,
                'published_at' => now(),
            ]);
            $row->update(['published_version_id' => $version->id, 'draft' => null]);
        });

        return $this->show();
    }

    public function versions(): JsonResponse
    {
        $rows = AssistantConfigVersion::query()->orderByDesc('version')->limit(50)->get();
        $names = User::query()->whereIn('id', $rows->pluck('published_by')->filter())->pluck('name', 'id');
        $live = AssistantConfig::query()->value('published_version_id');

        return response()->json(['data' => $rows->map(fn ($v) => [
            'version' => $v->version, 'published_at' => $v->published_at->toIso8601String(),
            'published_by' => $names[$v->published_by] ?? null, 'live' => $v->id === $live, 'config' => Settings::fill($v->config),
        ])->all()]);
    }

    /** Copies an old version into the draft. It goes live only when published. */
    public function restore(Request $request, int $version): JsonResponse
    {
        $old = AssistantConfigVersion::query()->where('version', $version)->firstOrFail();
        $row = AssistantConfig::query()->first() ?? new AssistantConfig;
        $row->draft = Settings::fill($old->config);
        $row->draft_updated_by = $request->user()->id;
        $row->save();

        return $this->show();
    }
}
