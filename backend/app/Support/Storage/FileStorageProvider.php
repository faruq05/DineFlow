<?php

namespace App\Support\Storage;

use Illuminate\Http\UploadedFile;

/** Storage is behind an interface; S3 adapter comes later (Stage 4). */
interface FileStorageProvider
{
    /** Stores the file under $directory and returns the relative path. */
    public function put(string $directory, UploadedFile $file): string;

    public function url(string $path): string;

    public function delete(string $path): void;
}
