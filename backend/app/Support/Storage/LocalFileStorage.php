<?php

namespace App\Support\Storage;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class LocalFileStorage implements FileStorageProvider
{
    private const DISK = 'public';

    public function put(string $directory, UploadedFile $file): string
    {
        $name = Str::ulid().'.'.$file->extension();

        return Storage::disk(self::DISK)->putFileAs($directory, $file, $name);
    }

    public function url(string $path): string
    {
        return Storage::disk(self::DISK)->url($path);
    }

    public function delete(string $path): void
    {
        Storage::disk(self::DISK)->delete($path);
    }
}
