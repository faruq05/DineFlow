<?php

namespace App\Modules\QRManagement\Models;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;

class DiningTable extends Model
{
    use BelongsToTenant;

    protected $table = 'dining_tables';

    protected $fillable = ['name', 'capacity', 'is_active', 'area'];

    protected $hidden = ['qr_token_hash'];

    protected $casts = ['is_active' => 'boolean', 'qr_issued_at' => 'datetime'];
}
