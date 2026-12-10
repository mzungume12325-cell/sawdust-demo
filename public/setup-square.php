<?php
// "Connect your Square" page: lets a new carver link their own Square account from their phone, without emailing a
// key to anyone or editing files on the server.
//
// It is ON only while the one-time setup code file exists one folder above public_html (SETUP_CODE_FILE, made with
// `node scripts/make-setup-code.mjs`). Without that file every address here answers 404.
//
// 1. The carver types the setup code and pastes their Square Production access token.
// 2. The token is checked with Square (GET /v2/locations) and their locations are listed; they pick one.
// 3. Token + location id are written into the server-only secrets file the site already reads
//    (../<server.secretsFile>, see load_config() in site-common.php), chmod 0600. Other keys in it are kept.
// 4. The setup code file is deleted, so the page turns itself off.
// The token is never shown again, logged or emailed. Wrong codes: at most 5 an hour from one (hashed) address.
// ?help shows the plain-language guide for getting the token.

require __DIR__ . '/site-common.php';

const SETUP_CODE_FILE = 'site-setup-code.txt';        // one folder above public_html, never in git
const SETUP_PENDING_FILE = 'site-setup-pending.json'; // step 1 -> step 2 (token + locations), next to it, 0600
const SETUP_MAX_WRONG = 5;                            // wrong codes per hour per address
const SETUP_PENDING_SECONDS = 1800;                   // time to pick a location after step 1
const SETUP_SQUARE_VERSION = '2026-11-18';

$above = dirname(__DIR__);
$codeFile = $above . '/' . SETUP_CODE_FILE;
$pendingFile = $above . '/' . SETUP_PENDING_FILE;
$secretsFile = $above . '/' . CARVER['server']['secretsFile'];

header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: no-referrer');
header('X-Robots-Tag: noindex, nofollow');
header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");

// ---------- Off unless the setup code file is there ----------
$expected = is_readable($codeFile) ? setup_normalize((string)file_get_contents($codeFile)) : '';
if ($expected === '') {
    http_response_code(404);
    header('Content-Type: text/html; charset=utf-8');
    if (is_readable(__DIR__ . '/404.html')) readfile(__DIR__ . '/404.html');
    else echo 'Not found.';
    exit;
}
header('Content-Type: text/html; charset=utf-8');
date_default_timezone_set(site_timezone());

/** "abcd-efgh 1234" -> "ABCDEFGH1234": spaces, dashes and case don't matter. */
function setup_normalize(string $code): string {
    return strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $code));
}

function h(string $s): string {
    return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/**
 * The ONE place this page talks to Square: GET /v2/locations with the token. Returns ['status' => http code (0 = no
 * answer), 'body' => decoded JSON or null]. Tests set the SAWDUST_SQUARE_FIXTURE environment variable to a JSON file
 * {"status": 200, "body": {...}} instead (a server environment variable, so no visitor can set it).
 */
function setup_square_locations(string $token): array {
    $fixture = getenv('SAWDUST_SQUARE_FIXTURE');
    if (is_string($fixture) && $fixture !== '' && is_readable($fixture)) {
        $f = json_decode((string)file_get_contents($fixture), true);
        return ['status' => (int)($f['status'] ?? 0), 'body' => $f['body'] ?? null];
    }
    if (!function_exists('curl_init')) return ['status' => 0, 'body' => null];
    $ch = curl_init('https://connect.squareup.com/v2/locations');
    curl_setopt_array($ch, [
        CURLOPT_HTTPGET => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 10,
        CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $token, 'Square-Version: ' . SETUP_SQUARE_VERSION, 'Accept: application/json'],
    ]);
    $raw = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    return ['status' => $code, 'body' => is_string($raw) ? json_decode($raw, true) : null];
}

/** Wrong-code timestamps from this address in the last hour (the address is only kept as a hash). */
function setup_rate_file(): ?string {
    $dir = private_dir();
    if ($dir === null) return null;
    $ip = trim(explode(',', $_SERVER['HTTP_X_FORWARDED_FOR'] ?? $_SERVER['REMOTE_ADDR'] ?? 'unknown')[0]);
    return $dir . '/rate-setup-' . substr(hash('sha256', $ip . '|setup-square|' . SITE_URL), 0, 16) . '.txt';
}
function setup_wrong_tries(): array {
    $f = setup_rate_file();
    $list = $f && is_readable($f) ? array_map('intval', file($f, FILE_IGNORE_NEW_LINES)) : [];
    return array_values(array_filter($list, fn($t) => $t > time() - 3600));
}
function setup_add_wrong_try(): int {
    $list = setup_wrong_tries();
    $list[] = time();
    $f = setup_rate_file();
    if ($f) @file_put_contents($f, implode("\n", $list));
    return count($list);
}

/** Writes a file only the site's own user can read (0600), replacing it in one step. */
function setup_write_private(string $file, string $text): bool {
    $tmp = $file . '.tmp-' . bin2hex(random_bytes(4));
    $old = umask(0077);
    $ok = @file_put_contents($tmp, $text) === strlen($text);
    umask($old);
    if (!$ok) { @unlink($tmp); return false; }
    @chmod($tmp, 0600);
    if (!@rename($tmp, $file)) { @unlink($tmp); return false; }
    @chmod($file, 0600);
    return true;
}

function setup_log(string $line): void {
    $dir = private_dir();
    if ($dir) @file_put_contents($dir . '/setup-log.txt', date('c') . " $line\n", FILE_APPEND);
}

// ---------- Page ----------
function page(string $title, string $body, int $status = 200): void {
    http_response_code($status);
    $themes = [
        'rustic' => ['ink' => '#17120e', 'paper' => '#f6efe4', 'sawdust' => '#ebddc8', 'blaze' => '#c4501a', 'deep' => '#a3410f', 'pine' => '#2f4b37', 'mute' => '#5c4a3c'],
        'clean' => ['ink' => '#1c2326', 'paper' => '#f7f7f4', 'sawdust' => '#e6e9e3', 'blaze' => '#2f6b4f', 'deep' => '#245540', 'pine' => '#2b4c66', 'mute' => '#4f5b5e'],
        'bold' => ['ink' => '#111111', 'paper' => '#fafafa', 'sawdust' => '#f0e9df', 'blaze' => '#b3261e', 'deep' => '#8f1d17', 'pine' => '#1f3a5f', 'mute' => '#4a4a4a'],
    ];
    $c = $themes[CARVER['theme'] ?? 'rustic'] ?? $themes['rustic'];
    $upper = (CARVER['theme'] ?? 'rustic') === 'clean' ? 'none' : 'uppercase';
    echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
        . '<meta name="robots" content="noindex, nofollow"><meta name="theme-color" content="' . $c['ink'] . '">'
        . '<title>' . h($title . ' · ' . SITE_NAME) . '</title><style>'
        . ':root{--ink:' . $c['ink'] . ';--paper:' . $c['paper'] . ';--sawdust:' . $c['sawdust'] . ';--blaze:' . $c['blaze'] . ';--deep:' . $c['deep'] . ';--pine:' . $c['pine'] . ';--mute:' . $c['mute'] . '}'
        . '*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:17px/1.55 "DM Sans","Segoe UI",system-ui,sans-serif}'
        . 'header{background:var(--ink);color:var(--paper);padding:18px 20px}header a{color:var(--paper);text-decoration:none;font-weight:700}'
        . 'main{max-width:560px;margin:0 auto;padding:28px 18px 60px}'
        . 'h1,h2{font-family:"Big Shoulders","Arial Narrow",Impact,sans-serif;font-weight:900;text-transform:' . $upper . ';line-height:.95;margin:0 0 14px}'
        . 'h1{font-size:44px}h2{font-size:28px;margin-top:28px}'
        . '.card{background:var(--sawdust);border-radius:24px;padding:22px 18px;margin-top:18px}'
        . 'label{display:block;font-weight:600;font-size:15px;margin-top:16px}'
        . 'input[type=text],input[type=password],textarea{display:block;width:100%;margin-top:6px;min-height:48px;padding:10px 14px;border:1px solid rgba(0,0,0,.2);border-radius:14px;background:var(--paper);color:var(--ink);font:inherit}'
        . 'textarea{min-height:96px;font-family:ui-monospace,Consolas,monospace;font-size:14px;word-break:break-all}'
        . 'button{margin-top:20px;width:100%;min-height:52px;border:0;border-radius:999px;background:var(--blaze);color:#fff;font:700 17px/1 inherit;cursor:pointer}'
        . '.choice{display:flex;gap:12px;align-items:flex-start;background:var(--paper);border-radius:14px;padding:14px;margin-top:10px;font-weight:400}'
        . '.choice input{width:22px;height:22px;margin-top:2px}.small{font-size:14px;color:var(--mute)}'
        . '.err{background:#fde8e4;color:#8f1d17;border-radius:14px;padding:12px 14px;margin-top:14px;font-weight:600}'
        . '.ok{background:var(--pine);color:var(--paper);border-radius:24px;padding:22px 18px;margin-top:18px}'
        . 'a{color:var(--deep)}ol li{margin-top:10px}code{background:var(--sawdust);padding:1px 5px;border-radius:6px}'
        . '</style></head><body><header><a href="/">' . h(SITE_NAME) . '</a></header><main>' . $body . '</main></body></html>';
    exit;
}

function start_form(string $error = ''): void {
    $body = '<h1>Connect your Square</h1>'
        . '<p>This links your own Square account to your website, so orders on the site send your customers Square invoices. '
        . 'It takes about five minutes. You only do it once.</p>'
        . '<p><a href="?help"><strong>How do I get my Square access token?</strong></a> Step by step, in plain words.</p>'
        . ($error !== '' ? '<p class="err" role="alert">' . h($error) . '</p>' : '')
        . '<form method="post" class="card" autocomplete="off"><input type="hidden" name="action" value="check">'
        . '<label for="code">Setup code<input type="text" id="code" name="code" required autocapitalize="characters" spellcheck="false" placeholder="e.g. ABCD-EFGH-JKLM-NPQR"></label>'
        . '<p class="small">The one-time code from the person who set up your website.</p>'
        . '<label for="token">Square Production access token<textarea id="token" name="token" required spellcheck="false" autocapitalize="off" placeholder="Paste it here"></textarea></label>'
        . '<p class="small">It works like a password: paste it only here, never in an email or text. This page never shows it again.</p>'
        . '<button type="submit">Check with Square</button></form>';
    page('Connect your Square', $body, $error !== '' ? 422 : 200);
}

$action = ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' ? (string)($_POST['action'] ?? '') : '';

// ---------- The guide ----------
if ($action === '' && isset($_GET['help'])) {
    page('How to get your Square access token', '<h1>Getting your Square access token</h1>'
        . '<p>Square calls the key that lets your website send invoices an <strong>access token</strong>. Here is how to get yours. '
        . 'A computer is easiest, but a phone works too.</p><ol>'
        . '<li>Go to <strong>developer.squareup.com</strong> and <strong>sign in</strong> with your normal Square email and password '
        . '(the same login as your Square app). There is nothing to buy.</li>'
        . '<li><strong>Create an application.</strong> On the Applications page, choose to create a new one. Any name is fine, '
        . 'for example <em>My website</em>. If Square asks what you are building, any answer is fine.</li>'
        . '<li>Open the application and choose <strong>Credentials</strong> in the menu on the left.</li>'
        . '<li>At the top of the page, switch from <strong>Sandbox</strong> to <strong>Production</strong>. '
        . '(Sandbox is only for testing and will not work here.)</li>'
        . '<li>In the <strong>Production Access token</strong> box, tap <strong>Show</strong>, then copy the whole token. '
        . 'It is a long line of letters and numbers. (Not the Application ID, which starts with <code>sq0idp-</code>.)</li>'
        . '<li>Come back to <a href="?">this page</a>, type your setup code, paste the token, and pick your Square location.</li></ol>'
        . '<h2>Keep it safe</h2><p>The token works like a password to your Square account. Paste it <strong>only</strong> into this page. '
        . 'Never email it, text it, or send it to anyone, including the person who built your website. '
        . 'If you think someone else has seen it, tell the person who set up your site so it can be changed.</p>'
        . '<p><a href="?"><strong>Back to Connect your Square</strong></a></p>');
}

// ---------- Too many wrong codes ----------
if ($action !== '' && count(setup_wrong_tries()) >= SETUP_MAX_WRONG) {
    page('Please wait', '<h1>Please wait an hour</h1><p class="err" role="alert">There were too many wrong setup codes from here. '
        . 'Please try again in an hour, or ask the person who set up your website for the code.</p>', 429);
}

// ---------- Step 1: check the code and the token ----------
if ($action === 'check') {
    $code = setup_normalize((string)($_POST['code'] ?? ''));
    if ($code === '' || !hash_equals($expected, $code)) {
        $n = setup_add_wrong_try();
        $left = max(0, SETUP_MAX_WRONG - $n);
        start_form('That setup code is not right.' . ($left > 0 ? " You can try $left more " . ($left === 1 ? 'time' : 'times') . ' this hour.' : ' Please wait an hour before trying again.'));
    }
    $token = trim(preg_replace('/^\s*Bearer\s+/i', '', (string)($_POST['token'] ?? '')));
    if ($token === '') start_form('Please paste your Square access token.');
    if (preg_match('/^sq0idp-/i', $token)) start_form('That is the Application ID. Please copy the Production access token from the same Credentials page.');
    if (preg_match('/^sq0csp-/i', $token)) start_form('That is the Application secret. Please copy the Production access token from the Credentials page instead.');
    if (!preg_match('/^[A-Za-z0-9_\-]{20,400}$/', $token)) start_form('That does not look like a Square access token. Please copy it again with the Copy button, and paste only the token.');

    $res = setup_square_locations($token);
    if ($res['status'] === 401 || $res['status'] === 403) {
        start_form('Square did not accept that token. Make sure you copied the Production access token (not the Sandbox one), all of it.');
    }
    if ($res['status'] !== 200 || !is_array($res['body'])) {
        start_form('We could not reach Square just now. Please wait a minute and try again.');
    }
    $locations = [];
    foreach ($res['body']['locations'] ?? [] as $l) {
        if (!is_array($l) || !preg_match('/^[A-Za-z0-9_-]{1,64}$/', (string)($l['id'] ?? ''))) continue;
        if (($l['status'] ?? 'ACTIVE') !== 'ACTIVE') continue;
        $addr = $l['address'] ?? [];
        $locations[] = [
            'id' => (string)$l['id'],
            'name' => mb_substr((string)($l['name'] ?? $l['business_name'] ?? 'Location'), 0, 120),
            'where' => mb_substr(trim(implode(', ', array_filter([$addr['locality'] ?? '', $addr['administrative_district_level_1'] ?? '']))), 0, 120),
            'timezone' => (string)($l['timezone'] ?? ''),
        ];
    }
    if (!$locations) start_form('Square accepted the token, but this Square account has no active locations. Please add or activate a location in Square, then try again.');

    $nonce = bin2hex(random_bytes(24));
    $pending = ['nonce' => hash('sha256', $nonce), 'token' => $token, 'locations' => $locations, 'created' => time()];
    if (!setup_write_private($pendingFile, json_encode($pending, JSON_UNESCAPED_SLASHES))) {
        start_form('The website could not save this step on the server. Please tell the person who set up your website.');
    }
    $list = '';
    foreach ($locations as $i => $l) {
        $list .= '<label class="choice"><input type="radio" name="location" value="' . h($l['id']) . '"' . ($i === 0 ? ' checked' : '') . ' required>'
            . '<span><strong>' . h($l['name']) . '</strong>' . ($l['where'] !== '' ? '<br><span class="small">' . h($l['where']) . '</span>' : '') . '</span></label>';
    }
    page('Pick your Square location', '<h1>Square said yes</h1><p>Your token works. Which Square location should website orders go to?'
        . (count($locations) === 1 ? ' You have one, so just tap the button.' : '') . '</p>'
        . '<form method="post" class="card"><input type="hidden" name="action" value="save"><input type="hidden" name="step" value="' . h($nonce) . '">'
        . $list . '<button type="submit">Connect this location</button></form>'
        . '<p class="small">Wrong account? <a href="?">Start again</a>.</p>');
}

// ---------- Step 2: save the token and location, then turn the page off ----------
if ($action === 'save') {
    $pending = is_readable($pendingFile) ? json_decode((string)file_get_contents($pendingFile), true) : null;
    $nonce = (string)($_POST['step'] ?? '');
    if (!is_array($pending) || $nonce === '' || !hash_equals((string)($pending['nonce'] ?? ''), hash('sha256', $nonce))) {
        setup_add_wrong_try();
        start_form('That step has run out. Please type the setup code and paste the token again.');
    }
    if (time() - (int)($pending['created'] ?? 0) > SETUP_PENDING_SECONDS) {
        @unlink($pendingFile);
        start_form('That took a while, so for safety please type the setup code and paste the token again.');
    }
    $chosen = null;
    foreach ($pending['locations'] as $l) if (hash_equals($l['id'], (string)($_POST['location'] ?? ''))) $chosen = $l;
    if ($chosen === null) start_form('Please pick one of your Square locations.');

    // Keep anything else already in the secrets file; replace only the Square settings.
    $secrets = is_readable($secretsFile) ? (include $secretsFile) : [];
    if (!is_array($secrets)) $secrets = [];
    $secrets['square_token'] = $pending['token'];
    $secrets['square_location'] = $chosen['id'];
    $secrets['square_env'] = 'production';
    if ($chosen['timezone'] !== '') $secrets['square_timezone'] = $chosen['timezone'];
    else unset($secrets['square_timezone']);
    $php = "<?php\n// Server-only secrets for " . SITE_URL . ". Written by setup-square.php on " . date('Y-m-d H:i T') . ". Never put this file in git.\nreturn " . var_export($secrets, true) . ";\n";
    if (!setup_write_private($secretsFile, $php)) {
        start_form('The website could not save the Square settings on the server. Please tell the person who set up your website.');
    }
    if (function_exists('opcache_invalidate')) @opcache_invalidate($secretsFile, true);
    @unlink($pendingFile);
    $off = @unlink($codeFile) || !file_exists($codeFile);
    setup_log('Square connected by setup-square.php: location ' . $chosen['id'] . ' (' . $chosen['name'] . ')' . ($off ? '' : '; COULD NOT DELETE the setup code file'));
    page('Square is connected', '<h1>All set</h1><div class="ok" role="status"><p style="margin:0"><strong>Square is connected to '
        . h($chosen['name']) . '.</strong> New orders on your website will now send your customers Square invoices.</p></div>'
        . ($off ? '<p>This setup page has turned itself off. Nobody can use it again.</p>'
                : '<p class="err">The page could not turn itself off. Please ask the person who set up your website to delete the setup code file.</p>')
        . '<p>Tip: place a small test order to yourself, then cancel the test invoice in your Square app.</p><p><a href="/">Back to the website</a></p>');
}

start_form();
