<?php
// Receives the website's contact form and on-site bid form.
// 1. Saves every request (and its photos) in a private folder next to public_html,
//    so nothing is lost even if email fails.
// 2. Emails it to the owner with the photos attached; Reply-To is the customer.
// Answers JSON: {"ok":true,"emailed":true|false} or {"ok":false,"error":"..."}.
// Addresses, phone, time zone and the private folder name come from carver.config.json (via site-common.php).

require __DIR__ . '/site-common.php';

define('TO_EMAIL', SITE_TO_EMAIL);
define('FROM_EMAIL', SITE_FROM_EMAIL);
define('FROM_NAME', SITE_NAME . ' website');
const MAX_PHOTOS = 6;
const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
const MAX_ATTACH_TOTAL = 18 * 1024 * 1024; // keep the email under Gmail's 25 MB limit
const MAX_PER_HOUR = 5; // per visitor

date_default_timezone_set(site_timezone()); // the carver's local time in emails and saved files
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

function reply(int $code, array $body): void {
    http_response_code($code);
    echo json_encode($body);
    exit;
}
function field(string $name, int $max = 2000): string {
    $v = isset($_POST[$name]) && is_string($_POST[$name]) ? $_POST[$name] : '';
    $v = trim(str_replace("\r\n", "\n", $v));
    return function_exists('mb_substr') ? mb_substr($v, 0, $max) : substr($v, 0, $max);
}
function one_line(string $v): string {
    return trim(preg_replace('/[\r\n\t]+/', ' ', $v));
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') reply(405, ['ok' => false, 'error' => 'POST only']);

// Bots fill every field, people never see this one.
if (field('website') !== '') reply(200, ['ok' => true, 'emailed' => true]);

$kind = field('form', 20) === 'bid' ? 'bid' : 'contact';
if ($kind === 'bid') require_feature('onSite');
$name = one_line(field('name', 120));
$email = one_line(field('email', 200));
$phone = one_line(field('phone', 40));
if ($name === '') reply(422, ['ok' => false, 'error' => 'Please add your name.']);
if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) reply(422, ['ok' => false, 'error' => 'That email address looks off.']);
if ($email === '' && $phone === '') reply(422, ['ok' => false, 'error' => 'Please add an email or phone number so I can reply.']);

$base = is_writable(dirname(__DIR__)) ? dirname(__DIR__) . '/' . CARVER['server']['requestsDir'] : __DIR__ . '/.' . CARVER['server']['requestsDir'];
if (!is_dir($base)) @mkdir($base, 0700, true);
if (!is_dir($base) || !is_writable($base)) reply(500, ['ok' => false, 'error' => 'Could not save the request.']);
// Only if it had to live inside the public folder: block web access to it.
if (strpos($base, __DIR__ . '/') === 0 && !is_file($base . '/.htaccess')) @file_put_contents($base . '/.htaccess', "Require all denied\n");

// Simple rate limit per visitor.
$ip = $_SERVER['HTTP_X_FORWARDED_FOR'] ?? $_SERVER['REMOTE_ADDR'] ?? 'unknown';
$ip = trim(explode(',', $ip)[0]);
$rateFile = $base . '/rate-' . substr(hash('sha256', $ip . 'lcc'), 0, 16) . '.txt';
$recent = array_filter(
    is_readable($rateFile) ? array_map('intval', file($rateFile, FILE_IGNORE_NEW_LINES)) : [],
    fn($t) => $t > time() - 3600
);
if (count($recent) >= MAX_PER_HOUR) reply(429, ['ok' => false, 'error' => 'Too many messages. Please call or text ' . SITE_PHONE . '.']);
$recent[] = time();
@file_put_contents($rateFile, implode("\n", $recent));

// The request itself.
$lines = [];
if ($kind === 'bid') {
    $town = one_line(field('town', 200));
    $measure = (float)str_replace(',', '.', field('measure', 20));
    $measureType = field('measureType', 20) === 'around' ? 'around' : 'across';
    $diameter = $measureType === 'around' ? $measure / M_PI : $measure;
    $height = one_line(field('height', 60));
    $idea = field('idea', 3000);
    $timing = one_line(field('timing', 200));
    if ($town === '') reply(422, ['ok' => false, 'error' => 'Please add the town or ZIP where the tree is.']);
    if ($measure <= 0 || $measure > 600) reply(422, ['ok' => false, 'error' => 'Please add the trunk size in inches.']);
    if ($idea === '') reply(422, ['ok' => false, 'error' => 'Please tell me what you would like carved.']);
    $sizeLine = $measureType === 'around'
        ? sprintf('%s in around the trunk (about %d in across)', rtrim(rtrim(number_format($measure, 1), '0'), '.'), round($diameter))
        : sprintf('%s in across', rtrim(rtrim(number_format($measure, 1), '0'), '.'));
    $subject = 'On-site bid request: ' . one_line(function_exists('mb_substr') ? mb_substr($idea, 0, 50) : substr($idea, 0, 50)) . ' (' . $town . ')';
    $lines = [
        'ON-SITE BID REQUEST', '',
        'What they want carved:', $idea, '',
        'Where: ' . $town,
        'Trunk size: ' . $sizeLine,
        'How tall it is now: ' . ($height ?: 'not said'),
        'Timing: ' . ($timing ?: 'not said'),
        '', 'Reply with prices for a few different heights.',
    ];
} else {
    $message = field('message', 5000);
    if ($message === '') reply(422, ['ok' => false, 'error' => 'Please write a message.']);
    $subject = 'Website inquiry from ' . $name;
    $lines = ['WEBSITE MESSAGE', '', $message];
}
$lines = array_merge($lines, ['', '---', 'Name: ' . $name, 'Email: ' . ($email ?: 'not given'), 'Phone: ' . ($phone ?: 'not given'), 'Sent: ' . date('D M j, Y g:i a T')]);

$id = date('Y-m-d-His') . '-' . $kind . '-' . bin2hex(random_bytes(3));
$dir = $base . '/' . $id;
@mkdir($dir, 0700);

// Photos (bid form). Only real images are kept.
$photos = [];
if (!empty($_FILES['photos']) && is_array($_FILES['photos']['name'])) {
    $finfo = function_exists('finfo_open') ? finfo_open(FILEINFO_MIME_TYPE) : null;
    $ext = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/heic' => 'heic', 'image/heif' => 'heif', 'image/gif' => 'gif'];
    $count = min(count($_FILES['photos']['name']), MAX_PHOTOS);
    for ($i = 0; $i < $count; $i++) {
        if (($_FILES['photos']['error'][$i] ?? 1) !== UPLOAD_ERR_OK) continue;
        $tmp = $_FILES['photos']['tmp_name'][$i];
        $size = (int)$_FILES['photos']['size'][$i];
        if ($size <= 0 || $size > MAX_PHOTO_BYTES || !is_uploaded_file($tmp)) continue;
        $mime = $finfo ? finfo_file($finfo, $tmp) : ($_FILES['photos']['type'][$i] ?? '');
        if (!isset($ext[$mime])) continue;
        $file = sprintf('photo-%d.%s', count($photos) + 1, $ext[$mime]);
        if (move_uploaded_file($tmp, $dir . '/' . $file)) $photos[] = ['file' => $file, 'mime' => $mime, 'size' => $size];
    }
}
if ($kind === 'bid' && count($photos) === 0) {
    $lines[] = 'Photos: none came through. Ask them to text photos to ' . SITE_PHONE . '.';
} elseif (count($photos) > 0) {
    $lines[] = 'Photos: ' . count($photos) . ' attached.';
}
$text = implode("\n", $lines) . "\n";
@file_put_contents($dir . '/request.txt', $text);

// Email with attachments.
$boundary = 'lcc' . bin2hex(random_bytes(12));
$headers = [
    'From: ' . FROM_NAME . ' <' . FROM_EMAIL . '>',
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="' . $boundary . '"',
];
if ($email !== '') $headers[] = 'Reply-To: ' . str_replace(['"', '<', '>'], '', $name) . ' <' . $email . '>';
// Mail lines may be at most 998 bytes: a message written as one long paragraph goes quoted-printable.
$textPart = str_replace("\n", "\r\n", $text);
$textEncoding = preg_match('/[^\r\n]{999}/', $textPart) ? 'quoted-printable' : '8bit';
if ($textEncoding === 'quoted-printable') $textPart = quoted_printable_encode($textPart);
$body = "--$boundary\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: $textEncoding\r\n\r\n" . $textPart . "\r\n";
$attached = 0;
foreach ($photos as $p) {
    if ($attached + $p['size'] > MAX_ATTACH_TOTAL) break;
    $data = chunk_split(base64_encode((string)file_get_contents($dir . '/' . $p['file'])));
    $body .= "--$boundary\r\nContent-Type: {$p['mime']}; name=\"{$p['file']}\"\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename=\"{$p['file']}\"\r\n\r\n$data\r\n";
    $attached += $p['size'];
}
$body .= "--$boundary--\r\n";
$encodedSubject = '=?UTF-8?B?' . base64_encode($subject) . '?=';
$emailed = site_mail(TO_EMAIL, $encodedSubject, $body, $headers);
@file_put_contents($dir . '/status.txt', ($emailed ? 'emailed' : 'EMAIL FAILED') . ' ' . date('c') . "\n");

reply(200, ['ok' => true, 'emailed' => (bool)$emailed]);
