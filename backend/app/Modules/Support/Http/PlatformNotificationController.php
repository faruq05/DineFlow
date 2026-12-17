<?php

namespace App\Modules\Support\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Platform\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use stdClass;

/** The bell for DineFlow staff. Each person sees only what their role allows, and reads are kept per person. */
class PlatformNotificationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $rows = $this->visible($user);

        return response()->json(['data' => $rows->take(30)->map(fn (stdClass $n) => [
            'id' => (int) $n->id, 'kind' => $n->kind, 'title' => $n->title, 'link' => $n->link, 'read' => $n->read_at !== null, 'at' => $n->created_at,
        ])->values()->all(), 'unread' => $rows->whereNull('read_at')->count()]);
    }

    public function read(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $ids = $this->visible($user)->whereNull('read_at')->pluck('id')->all();
        foreach ($ids as $id) {
            DB::table('platform_notification_reads')->insertOrIgnore(['notification_id' => $id, 'user_id' => $user->id, 'read_at' => now()]);
        }

        return response()->json(['ok' => true]);
    }

    private function staff(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }

    /** @return Collection<int, stdClass> */
    private function visible(User $user): Collection
    {
        return DB::table('notifications as n')->leftJoin('platform_notification_reads as r', fn ($j) => $j->on('r.notification_id', '=', 'n.id')->where('r.user_id', '=', $user->id))
            ->where('n.audience', 'platform')->select('n.*', 'r.read_at')->orderByDesc('n.id')->limit(100)->get()
            ->filter(fn (stdClass $n) => $n->permission === null || Permissions::userHas($user, $n->permission))->values();
    }
}
