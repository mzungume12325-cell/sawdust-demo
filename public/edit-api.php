<?php
// The owner's editor for the carving list (the /edit/ page talks to this file).
//
// How a change goes live depends on carver.config.json "editor.mode":
//
// "pull" (the default; no GitHub key on this server):
//   1. The owner saves in /edit/. This file checks the change and puts it in the outbox, in the private folder
//      (../<server.editorDir>/outbox/): the whole new public/carvings.json, any new photo (photo-sources/editor/...)
//      or approved article (content/blog/...), with a change number that only goes up.
//   2. Every 10 minutes GitHub (.github/workflows/pull-edits.yml) asks for the outbox (action=outbox), commits the
//      files to the repo, builds the site and sends it back here (action=deploy), then says which changes are live
//      (action=ack) so they are removed from the outbox. All three need the deploy key that only GitHub has.
// "push" (older sites): the owner pastes a GitHub key once; each save commits to the repo at once and
//   .github/workflows/publish.yml builds and sends the site here (action=deploy).
//
// The weekly helper (scripts/smart-weekly.mjs, run by GitHub every Monday) reads the visit counts from here,
// writes a draft (article, Facebook post, report, tip, listings for new carvings) and leaves it here. Nothing
// in a draft reaches the website until the owner approves it in /edit/.
// Nothing here can change prices without the owner's password. Private files (password hash, GitHub key in push
// mode, outbox, sessions) live in ../<server.editorDir>/, one folder above public_html, and are never in git.
// The mode, repo, branch and deploy key hash come from carver.config.json ("editor"). The X-LCC-Edit request header
// and the lcc_edit session name are fixed names the /edit/ page uses; they are not business details.

require __DIR__ . '/site-common.php';
require_feature('editor');

define('EDIT_REPO', CARVER['editor']['githubRepo']);
define('EDIT_BRANCH', CARVER['editor']['branch'] ?: 'main');
// sha256 of the deploy key. The key itself is a GitHub Actions secret (DEPLOY_KEY) and is not stored anywhere else.
// Empty = deploys from GitHub are refused until it is set in carver.config.json.
define('EDIT_DEPLOY_KEY_SHA256', CARVER['editor']['deployKeySha256'] ?? '');
define('EDIT_MODE', (CARVER['editor']['mode'] ?? 'pull') === 'push' ? 'push' : 'pull');
const EDIT_MIN_PASSWORD = 10;
// Pull mode: one outbox answer holds at most this many bytes of files (a single bigger change is still sent whole).
const OUTBOX_PAGE_BYTES = 8 * 1024 * 1024;
// The only files the editor may change in the repo (the workflow checks the same list: scripts/apply-outbox.mjs).
const OUTBOX_PATHS = '#^(public/carvings\.json|photo-sources/editor/[a-z0-9][a-z0-9-]{0,120}\.jpg|content/blog/[a-z0-9][a-z0-9-]{0,120}\.json)$#';
// Pull mode: a change still waiting after this many minutes is shown as stuck (GitHub checks every 10 minutes and
// its schedule can run late).
const PULL_STUCK_MINUTES = 45;

ini_set('serialize_precision', '-1'); // 1.5 stays "1.5" in the saved price list
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex');

function out(int $code, array $data): void {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}
function fail(int $code, string $msg): void { out($code, ['ok' => false, 'error' => $msg]); }

function edit_dir(): string {
    $dir = dirname(__DIR__) . '/' . CARVER['server']['editorDir'];
    if (!is_dir($dir)) @mkdir($dir, 0700, true);
    if (!is_dir($dir) || !is_writable($dir)) fail(500, 'The editor cannot save its files on the server. Tell Claude.');
    return $dir;
}
function read_json(string $file): ?array {
    $raw = is_readable($file) ? @file_get_contents($file) : false;
    $data = is_string($raw) ? json_decode($raw, true) : null;
    return is_array($data) ? $data : null;
}
function write_json(string $file, array $data): void {
    $tmp = $file . '.tmp' . bin2hex(random_bytes(4));
    if (@file_put_contents($tmp, json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), LOCK_EX) === false) fail(500, 'Could not save on the server.');
    @chmod($tmp, 0600);
    @rename($tmp, $file);
}

/** Counts tries of something (password, code) in a time window. True when there are too many. */
function too_many(string $dir, string $what, int $max, int $seconds, bool $add): bool {
    $file = "$dir/tries-$what.json";
    $now = time();
    $tries = array_values(array_filter(read_json($file) ?? [], fn($t) => is_int($t) && $t > $now - $seconds));
    if ($add) { $tries[] = $now; write_json($file, $tries); }
    return count($tries) > $max;
}

function body(): array {
    $data = json_decode((string)file_get_contents('php://input'), true);
    return is_array($data) ? $data : [];
}

// ---------- GitHub ----------

function gh_token(string $dir): ?string {
    $t = is_readable("$dir/github-token") ? trim((string)@file_get_contents("$dir/github-token")) : '';
    return $t !== '' ? $t : null;
}
// The one place that talks to api.github.com (push mode only). Tests load their own version first.
if (!function_exists('edit_github_http')) {
    /** Returns [status code, raw answer or false]. */
    function edit_github_http(string $token, string $method, string $url, ?string $json) {
        $ch = curl_init($url);
        $opts = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 8,
            CURLOPT_TIMEOUT => 40,
            CURLOPT_CUSTOMREQUEST => $method,
            CURLOPT_HTTPHEADER => [
                'Authorization: Bearer ' . $token,
                'Accept: application/vnd.github+json',
                'X-GitHub-Api-Version: 2022-11-28',
                'User-Agent: carver-site-editor',
                'Content-Type: application/json',
            ],
        ];
        if ($json !== null) $opts[CURLOPT_POSTFIELDS] = $json;
        curl_setopt_array($ch, $opts);
        $raw = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
        return [$code, $raw];
    }
}
/** GitHub API call. Returns [status code, decoded json or null]. */
function gh(string $token, string $method, string $path, ?array $payload = null): array {
    $json = $payload !== null ? json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) : null;
    [$code, $raw] = edit_github_http($token, $method, 'https://api.github.com' . $path, $json);
    return [(int)$code, is_string($raw) ? json_decode($raw, true) : null];
}
function gh_ok(array $res, string $step): array {
    [$code, $json] = $res;
    if ($code < 200 || $code >= 300 || !is_array($json)) {
        $why = is_array($json) && isset($json['message']) ? (string)$json['message'] : 'no answer';
        fail(502, "GitHub did not accept the change ($step: $code $why). Nothing was changed. Try again, or tell Claude.");
    }
    return $json;
}

// ---------- the price list ----------

function slugify(string $name): string {
    $s = strtolower(trim($name));
    $s = preg_replace('/[^a-z0-9]+/', '-', $s) ?? '';
    return trim($s, '-');
}
function is_half(float $n): bool { return abs($n * 2 - round($n * 2)) < 1e-9; }
function num($v) { $f = (float)$v; return abs($f - round($f)) < 1e-9 ? (int)round($f) : $f; }
function clean_text($v, int $max): string {
    $s = trim(preg_replace('/\s+/u', ' ', (string)$v) ?? '');
    return mb_substr($s, 0, $max);
}

/**
 * Checks one carving sent by the editor and returns only the fields the owner may change.
 * Everything is checked again here because this file is what ends up billing customers.
 */
function clean_design(array $in, string $label): array {
    $name = clean_text($in['name'] ?? '', 60);
    if (mb_strlen($name) < 2) fail(422, "$label: give the carving a name.");
    $blurb = clean_text($in['blurb'] ?? '', 700);
    if (mb_strlen($blurb) < 10) fail(422, "$name: write a sentence or two describing it.");
    $alt = clean_text($in['alt'] ?? '', 160);

    // The photo text is only replaced when the editor sends one; otherwise the carving keeps the text it has.
    $out = ['name' => $name, 'blurb' => $blurb];
    if ($alt !== '') $out['alt'] = $alt;
    $sizes = isset($in['sizes']) && is_array($in['sizes']) ? array_values($in['sizes']) : [];
    if ($sizes) {
        if (count($sizes) > 6) fail(422, "$name: 6 sizes at most.");
        $clean = [];
        $seen = [];
        foreach ($sizes as $s) {
            $h = (float)($s['h'] ?? 0);
            $price = (int)round((float)($s['price'] ?? 0));
            $sn = clean_text($s['name'] ?? '', 12);
            if ($sn === '') fail(422, "$name: every size needs a name, like Small.");
            if ($h < 0.5 || $h > 8 || !is_half($h)) fail(422, "$name: heights go from 0.5 to 8 ft, in half feet.");
            if ($price < 10 || $price > 5000) fail(422, "$name: a size price must be between $10 and $5,000.");
            if (isset($seen[(string)$h])) fail(422, "$name: two sizes have the same height.");
            $seen[(string)$h] = true;
            $clean[] = ['h' => num($h), 'price' => $price, 'name' => $sn];
        }
        usort($clean, fn($a, $b) => $a['h'] <=> $b['h']);
        $out['sizes'] = $clean;
        $out['min'] = $clean[0]['h'];
        $out['max'] = $clean[count($clean) - 1]['h'];
        // perFoot is not used for sized carvings but other code expects the field to exist.
        $out['perFoot'] = max(1, (int)round((float)($in['perFoot'] ?? 0)) ?: (int)round($clean[0]['price'] / max(0.5, (float)$clean[0]['h'])));
    } else {
        $perFoot = (int)round((float)($in['perFoot'] ?? 0));
        $min = (float)($in['min'] ?? 0);
        $max = (float)($in['max'] ?? 0);
        if ($perFoot < 10 || $perFoot > 500) fail(422, "$name: the price per foot must be between $10 and $500.");
        if ($min < 0.5 || $max > 8 || $min > $max || !is_half($min) || !is_half($max)) fail(422, "$name: heights go from 0.5 to 8 ft, in half feet, shortest first.");
        $out['sizes'] = null;
        $out['perFoot'] = $perFoot;
        $out['min'] = num($min);
        $out['max'] = num($max);
    }
    $sign = $in['sign'] ?? null;
    $out['sign'] = in_array($sign, ['always', 'optional'], true) ? $sign : null;
    $out['eagle'] = !empty($in['eagle']);
    $out['painted'] = !empty($in['painted']);
    return $out;
}

/** Puts the editor's carvings onto the current price list. Returns [new list, photo files to add, summary lines]. */
function apply_edits(array $catalog, array $edits, array $photos): array {
    $bySlug = [];
    foreach ($catalog['designs'] as $d) $bySlug[$d['slug']] = $d;
    $files = [];
    $summary = [];
    $stamp = base_convert((string)time(), 10, 36);

    foreach ($edits as $i => $in) {
        if (!is_array($in)) fail(422, 'The change did not arrive properly. Try again.');
        $slug = (string)($in['slug'] ?? '');
        $isNew = $slug === '';
        $fields = clean_design($in, 'Carving ' . ($i + 1));
        if ($isNew) {
            $slug = slugify($fields['name']);
            if ($slug === '') fail(422, 'Use letters or numbers in the carving name.');
            if (isset($bySlug[$slug])) fail(422, "There is already a carving called {$bySlug[$slug]['name']}. Pick another name.");
            $design = ['slug' => $slug];
        } else {
            if (!isset($bySlug[$slug])) fail(422, 'One of the carvings was not found. Reload the page and try again.');
            $design = $bySlug[$slug];
        }
        $before = $design;
        foreach ($fields as $k => $v) {
            if ($k === 'sizes' && $v === null) { unset($design['sizes'], $design['setOff'], $design['setSize']); continue; }
            $design[$k] = $v;
        }
        if (empty($design['alt'])) $design['alt'] = 'Chainsaw-carved ' . mb_strtolower($design['name']);
        // A "3 different sizes" discount cannot apply once there are fewer sizes than that.
        if (!empty($design['sizes']) && isset($design['setSize']) && count($design['sizes']) < (int)$design['setSize']) unset($design['setOff'], $design['setSize']);

        $key = $isNew ? (string)($in['photoKey'] ?? '') : $slug;
        $photoKey = $isNew ? $key : $slug;
        if (isset($photos[$photoKey]) && is_string($photos[$photoKey]) && $photos[$photoKey] !== '') {
            $bin = base64_decode(preg_replace('/^data:image\/jpeg;base64,/', '', $photos[$photoKey]), true);
            $info = is_string($bin) ? @getimagesizefromstring($bin) : false;
            if (!$info || $info[2] !== IMAGETYPE_JPEG) fail(422, "{$design['name']}: the photo could not be read. Try another photo.");
            if (strlen($bin) > 4 * 1024 * 1024) fail(422, "{$design['name']}: the photo is too big.");
            if ($info[0] < 480 || $info[1] < 480) fail(422, "{$design['name']}: the photo is too small. Use one straight from your phone.");
            $base = "$slug-$stamp";
            $files["photo-sources/editor/$base.jpg"] = $bin;
            $design['photo'] = "/photos/carvings/e/$base-480.webp";
            $design['big'] = "/photos/carvings/e/$base-1200.jpg";
        } elseif ($isNew) {
            fail(422, "{$design['name']}: add a photo.");
        }

        if ($isNew) $summary[] = "Added {$design['name']}";
        elseif ($design != $before) $summary[] = "Changed {$design['name']}";
        $bySlug[$slug] = $design;
    }
    // Carvings keep their place in the list and new ones go at the end. Carvings the editor did not send stay
    // as they are (the editor cannot delete).
    $catalog['designs'] = array_values($bySlug);
    return [$catalog, $files, $summary];
}

// ---------- putting a built site in place ----------

function rrmdir(string $dir): void {
    if (!is_dir($dir)) return;
    foreach (scandir($dir) ?: [] as $f) {
        if ($f === '.' || $f === '..') continue;
        $p = "$dir/$f";
        is_dir($p) && !is_link($p) ? rrmdir($p) : @unlink($p);
    }
    @rmdir($dir);
}
function list_files(string $dir, string $prefix = ''): array {
    $all = [];
    foreach (scandir($dir) ?: [] as $f) {
        if ($f === '.' || $f === '..') continue;
        if (is_dir("$dir/$f")) $all = array_merge($all, list_files("$dir/$f", "$prefix$f/"));
        else $all[] = "$prefix$f";
    }
    return $all;
}

/**
 * Stops the request unless it carries the key that only GitHub has (X-Deploy-Key; only its sha256 is in the
 * config, compared in constant time). Wrong keys are counted per address: after 10 in an hour that address is
 * refused for the rest of the hour, even with the right key.
 */
function require_deploy_key(string $dir): void {
    $who = 'key-' . substr(hash('sha256', (string)($_SERVER['REMOTE_ADDR'] ?? '')), 0, 16);
    if (too_many($dir, $who, 10, 3600, false)) fail(429, 'Too many wrong keys. Try again later.');
    $key = (string)($_SERVER['HTTP_X_DEPLOY_KEY'] ?? '');
    if (strlen(EDIT_DEPLOY_KEY_SHA256) === 64 && $key !== '' && hash_equals(EDIT_DEPLOY_KEY_SHA256, hash('sha256', $key))) return;
    too_many($dir, $who, 10, 3600, true);
    fail(403, 'Not allowed.');
}

// ---------- the outbox (pull mode) ----------
// ../<editorDir>/outbox/state.json        {"last": newest change number given out, "acked": newest one that is live}
// ../<editorDir>/outbox/c0000000012/      one saved change: change.json (number, time, summary, file list) + f0, f1...
// A change folder is written under a temporary name and renamed into place, so it is either all there or absent.
// Saving, reading and acknowledging hold outbox/lock, so two saves at the same moment get numbers in order and the
// second one starts from the first one's price list.

function outbox_dir(string $dir): string {
    $d = "$dir/outbox";
    if (!is_dir($d)) @mkdir($d, 0700, true);
    return $d;
}
/** Runs $work while holding the outbox lock and returns what it returns. */
function with_outbox_lock(string $dir, callable $work, bool $exclusive = true) {
    $h = @fopen(outbox_dir($dir) . '/lock', 'c');
    if (!$h || !flock($h, $exclusive ? LOCK_EX : LOCK_SH)) fail(500, 'The editor is busy. Try again in a moment.');
    try {
        return $work();
    } finally {
        flock($h, LOCK_UN);
        fclose($h);
    }
}
function outbox_state(string $dir): array {
    $s = read_json(outbox_dir($dir) . '/state.json') ?? [];
    return ['last' => (int)($s['last'] ?? 0), 'acked' => (int)($s['acked'] ?? 0)];
}
/** The saved changes with a number above $after, oldest first: [number => change.json + its folder]. */
function outbox_changes(string $dir, int $after): array {
    $out = [];
    foreach (glob(outbox_dir($dir) . '/c*', GLOB_ONLYDIR) ?: [] as $d) {
        if (!preg_match('#/c(\d{10})$#', $d, $m) || (int)$m[1] <= $after) continue;
        $meta = read_json("$d/change.json");
        if ($meta && is_array($meta['files'] ?? null)) $out[(int)$m[1]] = $meta + ['dir' => $d];
    }
    ksort($out);
    return $out;
}
/** The newest waiting copy of a repo file, or null when no waiting change has it. */
function outbox_latest(string $dir, string $path): ?string {
    $hit = null;
    foreach (outbox_changes($dir, outbox_state($dir)['acked']) as $c) {
        foreach ($c['files'] as $f) if (($f['path'] ?? '') === $path) $hit = "{$c['dir']}/{$f['file']}";
    }
    if ($hit === null) return null;
    $raw = @file_get_contents($hit);
    return is_string($raw) ? $raw : null;
}
/** Pull mode: the price list a change starts from, the newest waiting one or else the one on the site. */
function pull_catalog(string $dir): array {
    $raw = outbox_latest($dir, 'public/carvings.json');
    $catalog = $raw !== null ? json_decode($raw, true) : read_json(__DIR__ . '/carvings.json');
    if (!is_array($catalog) || empty($catalog['designs'])) fail(500, 'The price list could not be read. Tell Claude.');
    return $catalog;
}
/** Adds one change ([repo path => content]) to the outbox. Call it holding the lock. Returns its number. */
function outbox_add(string $dir, array $files, array $summary): int {
    $box = outbox_dir($dir);
    $state = outbox_state($dir);
    $id = $state['last'] + 1;
    $tmp = "$box/tmp-" . bin2hex(random_bytes(6));
    if (!@mkdir($tmp, 0700)) fail(500, 'Could not save on the server.');
    $list = [];
    foreach (array_values(array_keys($files)) as $n => $path) {
        $content = (string)$files[$path];
        if (!preg_match(OUTBOX_PATHS, (string)$path)) { rrmdir($tmp); fail(500, 'The change has a file the editor may not save. Tell Claude.'); }
        if (@file_put_contents("$tmp/f$n", $content) !== strlen($content)) { rrmdir($tmp); fail(500, 'Could not save on the server.'); }
        $list[] = ['path' => (string)$path, 'file' => "f$n", 'bytes' => strlen($content)];
    }
    write_json("$tmp/change.json", ['id' => $id, 'at' => time(), 'summary' => array_values($summary), 'files' => $list]);
    // The number is taken first: if the rename below fails, that number is skipped, never reused.
    write_json("$box/state.json", ['last' => $id, 'acked' => $state['acked']]);
    if (!@rename($tmp, sprintf('%s/c%010d', $box, $id))) { rrmdir($tmp); fail(500, 'Could not save on the server.'); }
    return $id;
}

/**
 * GitHub asks what is waiting (action=outbox). Answers {id, files: [{path, base64}], summary, more}: every change
 * after the last acknowledged one (or after ?after=N), oldest first, up to OUTBOX_PAGE_BYTES; a later change's copy
 * of a file replaces an earlier one's. id is the newest change in the answer; more = there are newer ones (ask
 * again with ?after=id). {id: null} when nothing is waiting. ?peek=1 answers only {id, pending} (no files).
 */
function outbox_page(string $dir): void {
    require_deploy_key($dir);
    $after = (string)($_GET['after'] ?? '');
    if ($after !== '' && !preg_match('/^\d{1,10}$/', $after)) fail(422, 'Bad after.');
    $peek = !empty($_GET['peek']);
    $answer = with_outbox_lock($dir, function () use ($dir, $after, $peek) {
        $from = max(outbox_state($dir)['acked'], (int)$after);
        $changes = outbox_changes($dir, $from);
        if (!$changes) return ['ok' => true, 'id' => null, 'pending' => 0, 'files' => [], 'summary' => [], 'more' => false];
        if ($peek) return ['ok' => true, 'id' => (int)max(array_keys($changes)), 'pending' => count($changes)];
        $files = [];
        $summary = [];
        $bytes = 0;
        $id = null;
        foreach ($changes as $cid => $c) {
            $size = (int)array_sum(array_column($c['files'], 'bytes'));
            if ($id !== null && $bytes + $size > OUTBOX_PAGE_BYTES) break;
            foreach ($c['files'] as $f) {
                // Only the editor's own files, whatever else may have been put in the folder.
                if (!preg_match(OUTBOX_PATHS, (string)($f['path'] ?? '')) || !preg_match('/^f\d+$/',(string)($f['file'] ?? ''))) continue;
                $content = @file_get_contents("{$c['dir']}/{$f['file']}");
                if (!is_string($content)) fail(500, "Change $cid could not be read.");
                unset($files[$f['path']]); // keep the order the files were last saved in
                $files[$f['path']] = $content;
            }
            $summary = array_merge($summary, (array)($c['summary'] ?? []));
            $bytes += $size;
            $id = $cid;
        }
        $list = [];
        foreach ($files as $path => $content) $list[] = ['path' => $path, 'base64' => base64_encode($content)];
        return ['ok' => true, 'id' => $id, 'pending' => count($changes), 'files' => $list, 'summary' => $summary, 'more' => max(array_keys($changes)) > $id];
    }, false);
    out(200, $answer);
}

/** GitHub says changes up to this number are live (action=ack, POST id). They are removed from the outbox. */
function outbox_ack(string $dir): void {
    require_deploy_key($dir);
    $raw = (string)($_POST['id'] ?? (body()['id'] ?? ''));
    if (!preg_match('/^\d{1,10}$/', $raw)) fail(422, 'Missing id.');
    $id = (int)$raw;
    $left = with_outbox_lock($dir, function () use ($dir, $id) {
        $state = outbox_state($dir);
        if ($id > $state['last']) fail(422, 'There is no change with that number.');
        foreach (outbox_changes($dir, 0) as $cid => $c) if ($cid <= $id) rrmdir($c['dir']);
        write_json(outbox_dir($dir) . '/state.json', ['last' => $state['last'], 'acked' => max($state['acked'], $id)]);
        $left = count(outbox_changes($dir, 0));
        // Photos kept to show in the editor while they were waiting: the site has them now.
        if ($left === 0) array_map('unlink', glob("$dir/photo-*.jpg") ?: []);
        return $left;
    });
    out(200, ['ok' => true, 'acked' => $id, 'pending' => $left]);
}

function deploy_site(string $dir): void {
    require_deploy_key($dir);
    $sha = (string)($_POST['sha'] ?? '');
    if (!preg_match('/^[0-9a-f]{40}$/', $sha)) fail(422, 'Missing commit.');
    $up = $_FILES['site'] ?? null;
    if (!is_array($up) || ($up['error'] ?? 1) !== UPLOAD_ERR_OK || !is_uploaded_file($up['tmp_name'])) fail(422, 'The site file did not arrive (upload error ' . (is_array($up) ? (int)$up['error'] : -1) . ').');
    @set_time_limit(300);

    $zip = new ZipArchive();
    if ($zip->open($up['tmp_name']) !== true) fail(422, 'The site file is not a zip.');
    $names = [];
    for ($i = 0; $i < $zip->numFiles; $i++) {
        $n = (string)$zip->getNameIndex($i);
        if ($n === '' || $n[0] === '/' || strpos($n, '..') !== false || strpos($n, '\\') !== false) fail(422, 'The site file has an unsafe path.');
        $names[$n] = true;
    }
    foreach (['index.html', 'carvings.json', 'edit-api.php', 'carve-order.php', '.htaccess', '404.html'] as $must) {
        if (!isset($names[$must])) fail(422, "The site file is missing $must, so it was not used.");
    }
    $tmp = "$dir/incoming-" . bin2hex(random_bytes(6));
    if (!@mkdir($tmp, 0700) || !$zip->extractTo($tmp)) { rrmdir($tmp); fail(500, 'Could not unpack the site.'); }
    $zip->close();
    if (!is_array(read_json("$tmp/carvings.json"))) { rrmdir($tmp); fail(422, 'The new price list is not readable, so the site was not changed.'); }

    $files = list_files($tmp);
    $failed = 0;
    foreach ($files as $rel) {
        $to = __DIR__ . '/' . $rel;
        if (!is_dir(dirname($to))) @mkdir(dirname($to), 0755, true);
        if (!@rename("$tmp/$rel", $to) && !@copy("$tmp/$rel", $to)) $failed++;
        else @chmod($to, 0644);
    }
    rrmdir($tmp);
    if ($failed > 0) fail(500, "$failed files could not be put in place.");

    // Old build files (code with a new name on every build) are removed so they do not pile up.
    $keep = array_flip($files);
    if (is_dir(__DIR__ . '/_next')) {
        foreach (list_files(__DIR__ . '/_next', '_next/') as $rel) if (!isset($keep[$rel])) @unlink(__DIR__ . '/' . $rel);
    }
    write_json("$dir/deployed.json", ['sha' => $sha, 'at' => time(), 'files' => count($files)]);
    $pending = read_json("$dir/pending.json");
    if ($pending && ($pending['sha'] ?? '') === $sha) { @unlink("$dir/pending.json"); array_map('unlink', glob("$dir/photo-*.jpg") ?: []); }
    out(200, ['ok' => true, 'files' => count($files)]);
}

// ---------- the weekly helper ----------

function smart_dir(string $dir): string {
    $d = "$dir/smart";
    if (!is_dir($d)) @mkdir($d, 0700, true);
    return $d;
}
/** Like clean_text but keeps line breaks, for articles and posts. */
function clean_long($v, int $max): string {
    $s = str_replace(["\r\n", "\r"], "\n", (string)$v);
    $s = preg_replace('/[^\S\n]+/u', ' ', $s) ?? '';
    $s = preg_replace('/ ?\n ?/u', "\n", $s) ?? '';
    $s = preg_replace('/\n{3,}/u', "\n\n", $s) ?? '';
    return mb_substr(trim($s), 0, $max);
}
/** Today in the carver's own time zone (location.timezone). */
function today_central(): string { return (new DateTime('now', new DateTimeZone(site_timezone())))->format('Y-m-d'); }

/** What the helper remembers between weeks: which carvings it has already written up, and how past drafts went. */
function smart_state(string $dir): array {
    $file = smart_dir($dir) . '/state.json';
    $state = read_json($file);
    if (!$state) {
        // First run: every carving already on the site counts as written up, so only new ones get a listing draft.
        $catalog = read_json(__DIR__ . '/carvings.json');
        $state = ['listed' => array_column($catalog['designs'] ?? [], 'slug'), 'history' => []];
        write_json($file, $state);
    }
    return $state;
}

/** Daily visit totals for the last $days full days (yesterday and back), oldest first. */
function smart_visits(string $dir, int $days): array {
    $tz = new DateTimeZone(site_timezone());
    $out = [];
    for ($i = $days; $i >= 1; $i--) {
        $day = (new DateTime("-$i days", $tz))->format('Y-m-d');
        $d = read_json("$dir/visits/$day.json") ?? [];
        $out[] = ['day' => $day, 'views' => (object)($d['views'] ?? []), 'from' => (object)($d['from'] ?? []), 'visitors' => count($d['seen'] ?? [])];
    }
    return $out;
}

/** Checks an article (from the helper, or as edited by the owner) and returns only its fields. */
function clean_article(array $in, array $slugs): array {
    $title = clean_text($in['title'] ?? '', 90);
    if (mb_strlen($title) < 10) fail(422, 'The article needs a title.');
    $body = clean_long($in['body'] ?? '', 8000);
    if (mb_strlen($body) < 300) fail(422, 'The article is too short to publish.');
    $carvings = [];
    foreach ((array)($in['carvings'] ?? []) as $s) if (is_string($s) && isset($slugs[$s]) && !in_array($s, $carvings, true)) $carvings[] = $s;
    return ['title' => $title, 'description' => clean_text($in['description'] ?? '', 170), 'body' => $body, 'carvings' => array_slice($carvings, 0, 4)];
}

/** The weekly job leaves a new draft. The one before it goes into the helper's memory with what the owner did. */
function smart_save_draft(string $dir): void {
    require_deploy_key($dir);
    $raw = (string)file_get_contents('php://input');
    if (strlen($raw) > 200000) fail(422, 'The draft is too big.');
    $in = json_decode($raw, true);
    if (!is_array($in)) fail(422, 'The draft could not be read.');
    $catalog = read_json(__DIR__ . '/carvings.json');
    $names = [];
    foreach ($catalog['designs'] ?? [] as $d) $names[$d['slug']] = $d['name'];
    if (!$names) fail(500, 'The price list could not be read.');
    $week = (string)($in['week'] ?? '');
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $week)) $week = today_central();

    $listings = [];
    foreach ((array)($in['listings'] ?? []) as $l) {
        $slug = is_array($l) ? (string)($l['slug'] ?? '') : '';
        $blurb = is_array($l) ? clean_text($l['blurb'] ?? '', 700) : '';
        if (isset($names[$slug]) && mb_strlen($blurb) >= 10) $listings[] = ['slug' => $slug, 'name' => $names[$slug], 'blurb' => $blurb, 'status' => 'new'];
    }
    $fb = clean_long($in['facebook'] ?? '', 1500);
    $draft = [
        'id' => bin2hex(random_bytes(6)),
        'week' => $week,
        'at' => time(),
        'report' => is_array($in['report'] ?? null) ? $in['report'] : [],
        'summary' => clean_long($in['summary'] ?? '', 700),
        'tip' => clean_long($in['tip'] ?? '', 700),
        'facebook' => $fb !== '' ? ['text' => $fb, 'status' => 'new'] : null,
        'article' => is_array($in['article'] ?? null) ? clean_article($in['article'], $names) + ['status' => 'new'] : null,
        'listings' => $listings,
    ];

    $sdir = smart_dir($dir);
    $state = smart_state($dir);
    $old = read_json("$sdir/draft.json");
    if ($old) {
        $state['history'][] = [
            'week' => $old['week'] ?? '',
            'article' => $old['article'] ? ['title' => $old['article']['title'], 'result' => $old['article']['status']] : null,
            'facebook' => $old['facebook']['status'] ?? null,
            'listings' => array_map(fn($l) => ['slug' => $l['slug'], 'result' => $l['status']], $old['listings'] ?? []),
        ];
        $state['history'] = array_slice($state['history'], -26);
    }
    $state['listed'] = array_values(array_unique(array_merge($state['listed'] ?? [], array_keys($names))));
    write_json("$sdir/draft.json", $draft);
    write_json("$sdir/state.json", $state);

    $lines = ["Your website helper has this week's draft ready.", ''];
    if ($draft['article']) $lines[] = 'Article: ' . $draft['article']['title'];
    if ($draft['facebook']) $lines[] = 'A Facebook post to copy';
    if ($listings) $lines[] = count($listings) . ' new carving description' . (count($listings) === 1 ? '' : 's');
    if ($draft['tip'] !== '') { $lines[] = ''; $lines[] = 'Tip of the week: ' . $draft['tip']; }
    $lines[] = '';
    $lines[] = 'Nothing goes on your website until you approve it here:';
    $lines[] = 'https://' . ($_SERVER['HTTP_HOST'] ?? CARVER['domain']) . '/edit/';
    $headers = ['From: ' . SITE_NAME . ' <' . SITE_FROM_EMAIL . '>', 'Content-Type: text/plain; charset=utf-8'];
    site_mail(SITE_TO_EMAIL, 'Your weekly website draft is ready', implode("\n", $lines), $headers);
    out(200, ['ok' => true, 'id' => $draft['id']]);
}

/** Commits text files to the website's repository in one commit, on top of $head. Returns the new commit's sha. */
function gh_commit_files(string $token, string $head, array $files, string $message): string {
    $commit = gh_ok(gh($token, 'GET', '/repos/' . EDIT_REPO . "/git/commits/$head"), 'commit');
    $tree = [];
    foreach ($files as $path => $content) $tree[] = ['path' => $path, 'mode' => '100644', 'type' => 'blob', 'content' => $content];
    $newTree = gh_ok(gh($token, 'POST', '/repos/' . EDIT_REPO . '/git/trees', ['base_tree' => $commit['tree']['sha'], 'tree' => $tree]), 'files');
    $newCommit = gh_ok(gh($token, 'POST', '/repos/' . EDIT_REPO . '/git/commits', ['message' => $message, 'tree' => $newTree['sha'], 'parents' => [$head]]), 'commit');
    gh_ok(gh($token, 'PATCH', '/repos/' . EDIT_REPO . '/git/refs/heads/' . EDIT_BRANCH, ['sha' => $newCommit['sha']]), 'publish');
    return (string)$newCommit['sha'];
}

/** The owner approves one thing from the draft: the article, or a new description for one carving. */
function smart_approve(string $dir, array $in): void {
    $sdir = smart_dir($dir);
    $draftOk = function () use ($sdir, $in): array {
        $draft = read_json("$sdir/draft.json");
        if (!$draft || ($draft['id'] ?? '') !== (string)($in['id'] ?? '-')) fail(409, 'That draft has been replaced by a newer one. Reload the page.');
        return $draft;
    };

    if (EDIT_MODE === 'pull') {
        // Into the outbox, starting from the newest price list. An article name is taken when the site has that
        // article already or one waiting in the outbox has it.
        with_outbox_lock($dir, function () use ($dir, $sdir, $in, $draftOk) {
            $draft = $draftOk();
            $taken = fn(string $slug) => is_dir(__DIR__ . "/blog/$slug") || outbox_latest($dir, "content/blog/$slug.json") !== null;
            [$files, $summary, $draft] = smart_prepare(pull_catalog($dir), $draft, $in, $taken);
            outbox_add($dir, $files, $summary);
            write_json("$sdir/draft.json", $draft);
            out(200, ['ok' => true, 'draft' => $draft, 'status' => publish_status($dir)]);
        });
    }

    $token = gh_token($dir);
    if ($token === null) fail(422, 'Connect the website key first.');
    $draft = $draftOk();

    $ref = gh_ok(gh($token, 'GET', '/repos/' . EDIT_REPO . '/git/ref/heads/' . EDIT_BRANCH), 'branch');
    $head = (string)$ref['object']['sha'];
    $file = gh_ok(gh($token, 'GET', '/repos/' . EDIT_REPO . '/contents/public/carvings.json?ref=' . $head), 'price list');
    $catalog = json_decode((string)base64_decode((string)($file['content'] ?? '')), true);
    if (!is_array($catalog) || empty($catalog['designs'])) fail(502, 'The price list in GitHub could not be read. Nothing was changed. Tell Claude.');
    $taken = function (string $slug) use ($token, $head): bool {
        [$code] = gh($token, 'GET', '/repos/' . EDIT_REPO . "/contents/content/blog/$slug.json?ref=$head");
        return $code !== 404;
    };
    [$files, $summary, $draft, $catalog] = smart_prepare($catalog, $draft, $in, $taken);

    $sha = gh_commit_files($token, $head, $files, 'Helper: ' . $summary[0]);
    write_json("$sdir/draft.json", $draft);
    write_json("$dir/pending.json", ['sha' => $sha, 'at' => time(), 'summary' => $summary, 'catalog' => $catalog]);
    out(200, ['ok' => true, 'draft' => $draft, 'status' => publish_status($dir)]);
}

/**
 * The files an approval changes. $taken(slug) says whether an article name is already used.
 * Returns [repo path => content, summary lines, the draft as it is afterwards, the price list afterwards].
 */
function smart_prepare(array $catalog, array $draft, array $in, callable $taken): array {
    $slugs = [];
    foreach ($catalog['designs'] as $d) $slugs[$d['slug']] = true;

    $files = [];
    if (($in['what'] ?? '') === 'article') {
        if (!$draft['article'] || $draft['article']['status'] === 'published') fail(422, 'There is no article waiting.');
        $a = clean_article(($in['article'] ?? []) + ['carvings' => $draft['article']['carvings']], $slugs);
        $base = substr(slugify($a['title']), 0, 70);
        $base = trim($base, '-');
        if ($base === '') fail(422, 'Use letters or numbers in the title.');
        $slug = $base;
        for ($n = 2; $n <= 6; $n++) {
            if (!$taken($slug)) break;
            if ($n === 6) fail(422, 'There are already articles with that title. Change the title a little.');
            $slug = "$base-$n";
        }
        $post = ['slug' => $slug, 'date' => today_central()] + $a;
        $files["content/blog/$slug.json"] = json_encode($post, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n";
        $summary = ["Published the article \"{$a['title']}\""];
        $draft['article'] = $a + ['status' => 'published', 'slug' => $slug];
    } elseif (($in['what'] ?? '') === 'listing') {
        $slug = (string)($in['slug'] ?? '');
        $at = null;
        foreach ($draft['listings'] as $i => $l) if ($l['slug'] === $slug && $l['status'] !== 'published') $at = $i;
        if ($at === null || !isset($slugs[$slug])) fail(422, 'That carving is not waiting for a description.');
        $blurb = clean_text($in['blurb'] ?? '', 700);
        if (mb_strlen($blurb) < 10) fail(422, 'Write a sentence or two describing it.');
        foreach ($catalog['designs'] as &$d) if ($d['slug'] === $slug) $d['blurb'] = $blurb;
        unset($d);
        $files['public/carvings.json'] = json_encode($catalog, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n";
        $summary = ["New description for {$draft['listings'][$at]['name']}"];
        $draft['listings'][$at]['blurb'] = $blurb;
        $draft['listings'][$at]['status'] = 'published';
    } else {
        fail(422, 'Nothing to publish.');
    }
    return [$files, $summary, $draft, $catalog];
}

// ---------- requests ----------

$dir = edit_dir();
$action = (string)($_GET['action'] ?? '');
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($action === 'deploy') {
    if ($method !== 'POST') fail(405, 'POST only.');
    deploy_site($dir);
}
// Pull mode: GitHub fetches the waiting changes, and says which are live once it has deployed them. Same key.
if ($action === 'outbox') {
    if ($method !== 'GET') fail(405, 'GET only.');
    outbox_page($dir);
}
if ($action === 'ack') {
    if ($method !== 'POST') fail(405, 'POST only.');
    outbox_ack($dir);
}
// The weekly job (GitHub) reads the visit counts and leaves its draft. Same key as publishing.
if ($action === 'smart-stats') {
    require_deploy_key($dir);
    out(200, ['ok' => true, 'today' => today_central(), 'days' => smart_visits($dir, 28), 'state' => smart_state($dir)]);
}
if ($action === 'smart-draft') {
    if ($method !== 'POST') fail(405, 'POST only.');
    smart_save_draft($dir);
}

// Every other POST must come from the editor page itself: browsers do not let other sites add this header.
if ($method === 'POST' && ($_SERVER['HTTP_X_LCC_EDIT'] ?? '') !== '1') fail(403, 'Not allowed.');

if (!is_dir("$dir/sessions")) @mkdir("$dir/sessions", 0700, true);
ini_set('session.gc_maxlifetime', (string)(60 * 60 * 24 * 30));
session_save_path("$dir/sessions");
session_name('lcc_edit');
session_set_cookie_params(['lifetime' => 60 * 60 * 24 * 30, 'path' => '/', 'secure' => true, 'httponly' => true, 'samesite' => 'Strict']);
session_start();

$auth = read_json("$dir/auth.json");
$signedIn = $auth !== null && !empty($_SESSION['ok']) && ($_SESSION['v'] ?? '') === ($auth['v'] ?? '');

function need_login(bool $signedIn): void { if (!$signedIn) fail(401, 'Please sign in again.'); }
/** Can saves reach the website? Pull mode needs no key; push mode needs the owner's GitHub key. */
function has_key(string $dir): bool { return EDIT_MODE === 'pull' || gh_token($dir) !== null; }

/** What the editor shows about publishing: live, publishing (with minutes), or stuck. */
function publish_status(string $dir): array {
    if (EDIT_MODE === 'pull') {
        // Waiting in the outbox until GitHub has put it live (about every 10 minutes).
        $changes = outbox_changes($dir, outbox_state($dir)['acked']);
        if (!$changes) return ['state' => 'live'];
        $mins = (int)floor((time() - (int)(reset($changes)['at'] ?? time())) / 60);
        $summary = array_merge(...array_map(fn($c) => (array)($c['summary'] ?? []), array_values($changes)));
        return ['state' => $mins >= PULL_STUCK_MINUTES ? 'stuck' : 'publishing', 'minutes' => $mins, 'summary' => $summary, 'waiting' => count($changes)];
    }
    $pending = read_json("$dir/pending.json");
    if (!$pending) return ['state' => 'live'];
    $deployed = read_json("$dir/deployed.json");
    if ($deployed && ($deployed['sha'] ?? '') === ($pending['sha'] ?? '-')) { @unlink("$dir/pending.json"); return ['state' => 'live']; }
    $mins = (int)floor((time() - (int)($pending['at'] ?? time())) / 60);
    return ['state' => $mins >= 20 ? 'stuck' : 'publishing', 'minutes' => $mins, 'summary' => $pending['summary'] ?? []];
}

switch ($action) {
    case 'state':
        out(200, ['ok' => true, 'hasPassword' => $auth !== null, 'signedIn' => $signedIn, 'hasKey' => has_key($dir), 'mode' => EDIT_MODE, 'minPassword' => EDIT_MIN_PASSWORD]);

    // Emails a 6-digit code to the business address. Used to set the first password and to reset a forgotten one.
    case 'code':
        if ($method !== 'POST') fail(405, 'POST only.');
        if (too_many($dir, 'code', 4, 3600, true)) fail(429, 'Too many codes were sent. Wait an hour and try again.');
        $code = str_pad((string)random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        write_json("$dir/code.json", ['hash' => password_hash($code, PASSWORD_DEFAULT), 'until' => time() + 900, 'tries' => 0]);
        $headers = ['From: ' . SITE_NAME . ' <' . SITE_FROM_EMAIL . '>', 'Content-Type: text/plain; charset=utf-8'];
        $text = "Your website editor code is $code\n\nIt works for 15 minutes. If you did not ask for it, ignore this email: nothing changes without the code.";
        $sent = site_mail(SITE_TO_EMAIL, 'Website editor code', $text, $headers);
        if (!$sent) fail(500, 'The code email could not be sent. Tell Claude.');
        out(200, ['ok' => true]);

    case 'password':
        if ($method !== 'POST') fail(405, 'POST only.');
        $in = body();
        $saved = read_json("$dir/code.json");
        if (!$saved || time() > (int)$saved['until']) fail(422, 'That code has run out. Ask for a new one.');
        if ((int)$saved['tries'] >= 5) fail(429, 'Too many wrong tries. Ask for a new code.');
        $saved['tries'] = (int)$saved['tries'] + 1;
        write_json("$dir/code.json", $saved);
        if (!password_verify(preg_replace('/\D/', '', (string)($in['code'] ?? '')), (string)$saved['hash'])) fail(422, 'That code is not right. Check the email and try again.');
        $pw = (string)($in['password'] ?? '');
        if (strlen($pw) < EDIT_MIN_PASSWORD) fail(422, 'Use at least ' . EDIT_MIN_PASSWORD . ' characters for the password.');
        @unlink("$dir/code.json");
        $v = bin2hex(random_bytes(8)); // a new value signs out every other phone or computer
        write_json("$dir/auth.json", ['hash' => password_hash($pw, PASSWORD_DEFAULT), 'v' => $v, 'at' => time()]);
        session_regenerate_id(true);
        $_SESSION['ok'] = true;
        $_SESSION['v'] = $v;
        out(200, ['ok' => true]);

    case 'login':
        if ($method !== 'POST') fail(405, 'POST only.');
        if ($auth === null) fail(422, 'No password has been set yet.');
        if (too_many($dir, 'login', 8, 900, false)) fail(429, 'Too many wrong passwords. Wait 15 minutes, or use "Forgot password".');
        if (!password_verify((string)(body()['password'] ?? ''), (string)$auth['hash'])) {
            too_many($dir, 'login', 8, 900, true);
            fail(401, 'That password is not right.');
        }
        session_regenerate_id(true);
        $_SESSION['ok'] = true;
        $_SESSION['v'] = $auth['v'] ?? '';
        out(200, ['ok' => true]);

    case 'logout':
        $_SESSION = [];
        session_destroy();
        out(200, ['ok' => true]);

    // Push mode: the owner pastes a GitHub key once. It is tested, then kept in the private folder.
    case 'key':
        if ($method !== 'POST') fail(405, 'POST only.');
        need_login($signedIn);
        if (EDIT_MODE === 'pull') fail(404, 'This website does not need a GitHub key.');
        $token = trim((string)(body()['key'] ?? ''));
        if (!preg_match('/^[A-Za-z0-9_]{20,255}$/', $token)) fail(422, 'That does not look like a GitHub key. Copy the whole key and paste it again.');
        [$code, $repo] = gh($token, 'GET', '/repos/' . EDIT_REPO);
        if ($code !== 200 || !is_array($repo)) fail(422, 'GitHub did not accept that key for the website. Check that it was made for the website repository.');
        if (empty($repo['permissions']['push'])) fail(422, 'That key can read the website but not change it. Give it "Contents: Read and write".');
        if (@file_put_contents("$dir/github-token", $token, LOCK_EX) === false) fail(500, 'Could not save the key.');
        @chmod("$dir/github-token", 0600);
        out(200, ['ok' => true]);

    case 'get':
        need_login($signedIn);
        $status = publish_status($dir);
        if (EDIT_MODE === 'pull') {
            // The newest saved price list, also while it is still waiting to go live.
            $pending = $status['state'] !== 'live';
            $catalog = pull_catalog($dir);
        } else {
            $pending = $status['state'] === 'live' ? null : read_json("$dir/pending.json");
            $catalog = $pending['catalog'] ?? read_json(__DIR__ . '/carvings.json');
        }
        if (!is_array($catalog) || empty($catalog['designs'])) fail(500, 'The price list could not be read. Tell Claude.');
        $newPhotos = [];
        foreach (glob("$dir/photo-*.jpg") ?: [] as $f) $newPhotos[] = substr(basename($f), 6, -4);
        out(200, ['ok' => true, 'designs' => $catalog['designs'], 'status' => $status, 'hasKey' => has_key($dir), 'pendingPhotos' => $pending ? $newPhotos : []]);

    // A photo that was saved but is not on the site yet (still publishing).
    case 'photo':
        need_login($signedIn);
        $slug = slugify((string)($_GET['slug'] ?? ''));
        $f = "$dir/photo-$slug.jpg";
        if ($slug === '' || !is_readable($f)) fail(404, 'No photo.');
        header('Content-Type: image/jpeg');
        readfile($f);
        exit;

    case 'save':
        if ($method !== 'POST') fail(405, 'POST only.');
        need_login($signedIn);
        $token = EDIT_MODE === 'push' ? gh_token($dir) : null;
        if (EDIT_MODE === 'push' && $token === null) fail(422, 'Connect the website key first.');
        $in = body();
        $edits = isset($in['designs']) && is_array($in['designs']) ? array_values($in['designs']) : [];
        $photos = isset($in['photos']) && is_array($in['photos']) ? $in['photos'] : [];
        if (!$edits) fail(422, 'Nothing to save.');
        if (count($edits) > 40) fail(422, 'Too many carvings in one save.');

        if (EDIT_MODE === 'pull') {
            // Into the outbox. The lock makes saves one at a time, each starting from the one before it.
            $summary = with_outbox_lock($dir, function () use ($dir, $edits, $photos) {
                [$next, $files, $summary] = apply_edits(pull_catalog($dir), $edits, $photos);
                if (!$summary) return null;
                $all = ['public/carvings.json' => json_encode($next, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n"] + $files;
                outbox_add($dir, $all, $summary);
                // Shown in the editor until the site has the photo.
                foreach ($files as $path => $bin) {
                    $slug = preg_replace('/-[a-z0-9]+$/', '', basename($path, '.jpg'));
                    @file_put_contents("$dir/photo-$slug.jpg", $bin);
                }
                return $summary;
            });
            if ($summary === null) out(200, ['ok' => true, 'changed' => false, 'status' => publish_status($dir)]);
            out(200, ['ok' => true, 'changed' => true, 'summary' => $summary, 'status' => publish_status($dir)]);
        }

        // Start from the newest price list in GitHub so no other change is lost.
        $ref = gh_ok(gh($token, 'GET', '/repos/' . EDIT_REPO . '/git/ref/heads/' . EDIT_BRANCH), 'branch');
        $head = (string)$ref['object']['sha'];
        $commit = gh_ok(gh($token, 'GET', '/repos/' . EDIT_REPO . "/git/commits/$head"), 'commit');
        $file = gh_ok(gh($token, 'GET', '/repos/' . EDIT_REPO . '/contents/public/carvings.json?ref=' . $head), 'price list');
        $catalog = json_decode((string)base64_decode((string)($file['content'] ?? '')), true);
        if (!is_array($catalog) || empty($catalog['designs'])) fail(502, 'The price list in GitHub could not be read. Nothing was changed. Tell Claude.');

        [$next, $files, $summary] = apply_edits($catalog, $edits, $photos);
        if (!$summary) out(200, ['ok' => true, 'changed' => false, 'status' => publish_status($dir)]);

        $tree = [[
            'path' => 'public/carvings.json', 'mode' => '100644', 'type' => 'blob',
            'content' => json_encode($next, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n",
        ]];
        foreach ($files as $path => $bin) {
            $blob = gh_ok(gh($token, 'POST', '/repos/' . EDIT_REPO . '/git/blobs', ['content' => base64_encode($bin), 'encoding' => 'base64']), 'photo');
            $tree[] = ['path' => $path, 'mode' => '100644', 'type' => 'blob', 'sha' => $blob['sha']];
        }
        $newTree = gh_ok(gh($token, 'POST', '/repos/' . EDIT_REPO . '/git/trees', ['base_tree' => $commit['tree']['sha'], 'tree' => $tree]), 'files');
        $message = 'Editor: ' . implode(', ', array_slice($summary, 0, 6)) . (count($summary) > 6 ? ', and more' : '');
        $newCommit = gh_ok(gh($token, 'POST', '/repos/' . EDIT_REPO . '/git/commits', ['message' => $message, 'tree' => $newTree['sha'], 'parents' => [$head]]), 'commit');
        gh_ok(gh($token, 'PATCH', '/repos/' . EDIT_REPO . '/git/refs/heads/' . EDIT_BRANCH, ['sha' => $newCommit['sha']]), 'publish');

        // Keep what was saved so the editor shows it while the site is being rebuilt.
        foreach ($files as $path => $bin) {
            $slug = preg_replace('/-[a-z0-9]+$/', '', basename($path, '.jpg'));
            @file_put_contents("$dir/photo-$slug.jpg", $bin);
        }
        write_json("$dir/pending.json", ['sha' => $newCommit['sha'], 'at' => time(), 'summary' => $summary, 'catalog' => $next]);
        out(200, ['ok' => true, 'changed' => true, 'summary' => $summary, 'status' => publish_status($dir)]);

    // This week's draft from the helper (null until the first one arrives).
    case 'smart-get':
        need_login($signedIn);
        out(200, ['ok' => true, 'draft' => read_json(smart_dir($dir) . '/draft.json'), 'status' => publish_status($dir)]);

    case 'smart-approve':
        if ($method !== 'POST') fail(405, 'POST only.');
        need_login($signedIn);
        smart_approve($dir, body());

    // "Skip" on anything, or "I posted it" on the Facebook post. Nothing is published.
    case 'smart-mark':
        if ($method !== 'POST') fail(405, 'POST only.');
        need_login($signedIn);
        $in = body();
        $file = smart_dir($dir) . '/draft.json';
        $draft = read_json($file);
        if (!$draft || ($draft['id'] ?? '') !== (string)($in['id'] ?? '-')) fail(409, 'That draft has been replaced by a newer one. Reload the page.');
        $to = ($in['status'] ?? '') === 'used' ? 'used' : 'skipped';
        $what = (string)($in['what'] ?? '');
        if ($what === 'article' && $draft['article'] && $draft['article']['status'] === 'new') $draft['article']['status'] = 'skipped';
        elseif ($what === 'facebook' && $draft['facebook']) $draft['facebook']['status'] = $to;
        elseif ($what === 'listing') { foreach ($draft['listings'] as &$l) if ($l['slug'] === (string)($in['slug'] ?? '') && $l['status'] === 'new') $l['status'] = 'skipped'; unset($l); }
        else fail(422, 'Nothing to change.');
        write_json($file, $draft);
        out(200, ['ok' => true, 'draft' => $draft]);

    default:
        fail(404, 'Unknown request.');
}
