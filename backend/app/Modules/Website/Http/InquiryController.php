<?php

namespace App\Modules\Website\Http;

use App\Http\Controllers\Controller;
use App\Modules\Platform\Audit;
use App\Modules\Website\Models\WebsiteInquiry;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** DineFlow staff: messages and demo requests from the public website. Reads need support.view, changes support.manage. */
class InquiryController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $q = WebsiteInquiry::query()->with('handler')->orderByDesc('id');
        foreach (['status', 'kind'] as $field) {
            if ($value = $request->query($field)) {
                $q->where($field, $value);
            }
        }
        if ($search = trim((string) $request->query('q', ''))) {
            $like = '%'.str_replace(['%', '_'], ['\%', '\_'], $search).'%';
            $q->where(fn ($w) => $w->where('name', 'ilike', $like)->orWhere('email', 'ilike', $like)->orWhere('restaurant_name', 'ilike', $like)->orWhere('phone', 'ilike', $like));
        }

        return response()->json(['data' => $q->limit(300)->get()->map(fn (WebsiteInquiry $i) => $this->row($i))->all()]);
    }

    public function show(string $inquiry): JsonResponse
    {
        return response()->json(['data' => $this->row($this->find($inquiry))]);
    }

    public function update(Request $request, string $inquiry): JsonResponse
    {
        $i = $this->find($inquiry);
        $data = $request->validate([
            'status' => ['sometimes', Rule::in(WebsiteInquiry::STATUSES)],
            'note' => ['sometimes', 'nullable', 'string', 'max:3000'],
        ]);
        $i->fill($data);
        if ($i->isDirty()) {
            $i->fill(['handled_by' => $request->user()->id, 'handled_at' => now()])->save();
            Audit::record($request, 'website_inquiry_updated', null, ['reference' => $i->reference(), 'status' => $i->status]);
        }

        return response()->json(['data' => $this->row($i->load('handler'))]);
    }

    private function find(string $publicId): WebsiteInquiry
    {
        return WebsiteInquiry::query()->with('handler')->where('public_id', $publicId)->firstOrFail();
    }

    /** @return array<string, mixed> */
    private function row(WebsiteInquiry $i): array
    {
        return [
            'id' => $i->public_id, 'reference' => $i->reference(), 'kind' => $i->kind, 'topic' => $i->topic, 'status' => $i->status,
            'name' => $i->name, 'email' => $i->email, 'phone' => $i->phone, 'restaurant_name' => $i->restaurant_name, 'restaurant_type' => $i->restaurant_type,
            'branches' => $i->branches, 'preferred_time' => $i->preferred_time, 'message' => $i->message, 'note' => $i->note,
            'handled_by' => $i->handler?->name, 'handled_at' => $i->handled_at?->toIso8601String(), 'created_at' => $i->created_at->toIso8601String(),
        ];
    }
}
