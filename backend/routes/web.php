<?php

use Illuminate\Support\Facades\Route;

Route::get('/', fn () => response()->json(['app' => 'DineFlow API', 'docs' => '/api/v1']));
