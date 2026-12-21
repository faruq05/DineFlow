<?php

namespace App\Modules\Support;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** Ticket attachments: kept on the private disk, opened only through a signed-in route that checks who is asking. */
class Files
{
    /** @return array<string, list<string>> */
    public static function rules(): array
    {
        return [
            'attachments' => ['sometimes', 'array', 'max:5'],
            'attachments.*' => ['file', 'max:5120', 'mimes:jpg,jpeg,png,webp,pdf,txt'],
        ];
    }

    public static function save(Request $request, int $messageId, int $tenantId): void
    {
        foreach ($request->file('attachments', []) as $file) {
            DB::table('support_attachments')->insert([
                'message_id' => $messageId, 'tenant_id' => $tenantId, 'path' => $file->store("support/$tenantId", 'local'),
                'name' => mb_substr($file->getClientOriginalName(), 0, 160), 'mime' => (string) $file->getMimeType(),
                'size' => (int) $file->getSize(), 'sha256' => (string) hash_file('sha256', $file->getRealPath()), 'created_at' => now(),
            ]);
        }
    }

    public static function download(string $path, string $name): StreamedResponse
    {
        abort_unless(Storage::disk('local')->exists($path), 404);

        return Storage::disk('local')->download($path, $name);
    }
}
