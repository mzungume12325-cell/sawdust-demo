<?php
// Carving orders from the Custom/Carvings page (components/CarvingOrderForm.tsx).
// Prices come from carvings.json (same file the form shows); this script re-does all the math, so the
// browser's numbers are never trusted. Several carvings per order; shipping only if every one is shipMaxFeet or less.
// 1. Saves the order in ../<requestsDir>/ (private, survives deploys).
// 2. With Square connected (../<secretsFile>): one invoice, the deposit share (payments.depositPercent) now, the
//    rest due when it is ready (readyDays), emailed by Square; returns its payment link for the "Pay the deposit" button.
// 3. Emails the owner the order.
// Pickup places come from carver.config.json ("pickup"), the business details from carver-config.php.

require __DIR__ . '/site-common.php';

const MAX_PER_HOUR = 5;
define('GET_IT', array_map(fn($label) => 'Pick up at ' . $label, pickup_labels()) + ['ship' => 'Ship it']);

date_default_timezone_set(site_timezone());
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

function reply(int $code, array $body): void {
    http_response_code($code);
    echo json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}
function field(string $name, int $max = 2000): string {
    $v = isset($_POST[$name]) && is_string($_POST[$name]) ? $_POST[$name] : '';
    $v = trim(str_replace("\r\n", "\n", $v));
    return mb_substr($v, 0, $max);
}
function one_line(string $v): string {
    return trim(preg_replace('/[\r\n\t]+/', ' ', $v));
}
function feet(float $h): string {
    $whole = (int)floor($h);
    return ($whole > 0 ? $whole : '') . (fmod($h, 1.0) ? '½' : '') . ' ft';
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') reply(405, ['ok' => false, 'error' => 'POST only']);
if (field('website') !== '') reply(200, ['ok' => true]); // bots fill the hidden field

$catalog = json_decode((string)@file_get_contents(__DIR__ . '/carvings.json'), true);
if (!is_array($catalog) || empty($catalog['designs'])) reply(500, ['ok' => false, 'error' => 'Price list missing. Please call or text ' . SITE_PHONE . '.']);
$designs = [];
foreach ($catalog['designs'] as $d) $designs[$d['slug']] = $d;

// ---------- Read and check the carvings ----------
$raw = json_decode(field('items', 20000), true);
if (!is_array($raw) || count($raw) === 0) reply(422, ['ok' => false, 'error' => 'Please pick at least one carving.']);
if (count($raw) > (int)$catalog['maxItems']) reply(422, ['ok' => false, 'error' => 'For more than ' . $catalog['maxItems'] . ' carvings, please call or text ' . SITE_PHONE . '.']);

// Names of the two paint extras (carver.config.json "extras").
$xColor = ['label' => (string)(CARVER['extras']['color']['label'] ?? ''), 'short' => (string)(CARVER['extras']['color']['short'] ?? '')];
$xAccent = ['label' => (string)(CARVER['extras']['accent']['label'] ?? ''), 'short' => (string)(CARVER['extras']['accent']['short'] ?? '')];

$items = [];
$lines = [];
$carvingsCents = 0;
foreach (array_values($raw) as $n => $it) {
    $no = $n + 1;
    $d = $designs[$it['design'] ?? ''] ?? null;
    if (!$d) reply(422, ['ok' => false, 'error' => "Carving $no: please pick a design."]);
    $h = (float)($it['height'] ?? 0);
    // Designs with "sizes" (small, medium, large...) sell only those heights, each at its set price.
    $size = null;
    if (!empty($d['sizes'])) {
        foreach ($d['sizes'] as $s) if (abs($s['h'] - $h) < 1e-9) $size = $s;
        if (!$size) reply(422, ['ok' => false, 'error' => "Carving $no: {$d['name']} comes in " . implode(', ', array_map(fn($s) => $s['name'] . ' ' . feet($s['h']), $d['sizes'])) . '.']);
    } elseif ($h < $d['min'] - 1e-9 || $h > $d['max'] + 1e-9 || abs($h * 2 - round($h * 2)) > 1e-9) {
        reply(422, ['ok' => false, 'error' => "Carving $no: {$d['name']} comes from " . feet($d['min']) . ' to ' . feet($d['max']) . ' in half feet.']);
    }
    $sign = 'none';
    $words = '';
    if ($d['sign']) {
        $sign = in_array($it['sign'] ?? '', ['welcome', 'custom', 'none'], true) ? $it['sign'] : 'welcome';
        if ($sign === 'none' && $d['sign'] !== 'optional') $sign = 'welcome';
        if ($sign === 'custom') {
            $words = one_line(mb_substr((string)($it['words'] ?? ''), 0, (int)$catalog['maxWords']));
            if ($words === '') reply(422, ['ok' => false, 'error' => "Carving $no: type what the sign should say, or pick Welcome."]);
        }
    }
    $painted = !empty($d['painted']); // comes painted: never charged for the color extra
    // The paint extras (names in carver.config.json "extras", empty label = not offered) are only for designs
    // marked "eagle"; same rules as canColor() / canAccent() in lib/carvings.ts.
    $colored = !$painted && !empty($d['eagle']) && $xColor['label'] !== '' && !empty($it['colored']);
    $white = !empty($d['eagle']) && $xAccent['label'] !== '' && !empty($it['white']);

    $label = $d['name'] . ', ' . ($size ? $size['name'] . ' ' : '') . feet($h);
    $base = $size ? (int)$size['price'] * 100 : (int)round($d['perFoot'] * $h * 100);
    $detail = [];
    if ($d['sign']) $detail[] = $sign === 'custom' ? "Sign: \"$words\"" : ($sign === 'welcome' ? 'Sign: "Welcome"' : 'No sign');
    if ($painted) $detail[] = 'painted';
    elseif ($colored) $detail[] = $xColor['short'];
    if ($white) $detail[] = $xAccent['short'];
    $lines[] = ['name' => $label, 'cents' => $base, 'note' => $detail ? implode(' · ', $detail) : ''];
    $itemCents = $base;
    if ($sign === 'custom') { $lines[] = ['name' => "Custom sign words ($label)", 'cents' => $catalog['customWords'] * 100]; $itemCents += $catalog['customWords'] * 100; }
    if ($colored) { $lines[] = ['name' => "{$xColor['label']} ($label)", 'cents' => $catalog['colored'] * 100]; $itemCents += $catalog['colored'] * 100; }
    if ($white) { $lines[] = ['name' => "{$xAccent['label']} ($label)", 'cents' => $catalog['eagleWhite'] * 100]; $itemCents += $catalog['eagleWhite'] * 100; }
    $carvingsCents += $itemCents;
    $items[] = ['label' => $label, 'detail' => $detail ? implode(' · ', $detail) : 'as shown', 'cents' => $itemCents, 'height' => $h, 'design' => $d['slug']];
}

// ---------- Set discounts ("setOff": once per group of "setSize" different sizes, default all; same rule as lib/carvings.ts) ----------
$setDiscounts = [];
$setCents = 0;
foreach ($designs as $d) {
    if (empty($d['sizes']) || empty($d['setOff'])) continue;
    $k = min((int)($d['setSize'] ?? count($d['sizes'])), count($d['sizes']));
    $counts = [];
    foreach ($d['sizes'] as $s) {
        $counts[] = count(array_filter($items, fn($i) => $i['design'] === $d['slug'] && abs($i['height'] - $s['h']) < 1e-9));
    }
    // Most groups of $k different sizes: the largest t with sum(min(count, t)) >= k * t.
    $sets = 0;
    while ($k > 0 && array_sum(array_map(fn($c) => min($c, $sets + 1), $counts)) >= $k * ($sets + 1)) $sets++;
    if ($sets > 0) {
        $cents = $sets * (int)$d['setOff'] * 100;
        $setDiscounts[] = ['name' => $k . ' different ' . strtolower($d['name']) . ' sizes' . ($sets > 1 ? " x $sets" : ''), 'cents' => $cents];
        $setCents += $cents;
    }
}

// ---------- How they get it + contact ----------
$getIt = field('getIt', 20);
if (!isset(GET_IT[$getIt])) reply(422, ['ok' => false, 'error' => 'Please choose pickup or shipping.']);
const SHIP_STATES = ['AL','AZ','AR','CA','CO','CT','DE','DC','FL','GA','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY'];
$street = one_line(field('street', 120));
$city = one_line(field('city', 60));
$state = strtoupper(one_line(field('state', 2)));
$zip = one_line(field('zip', 10));
$address = '';
$shipCents = 0;
if ($getIt === 'ship') {
    foreach ($items as $i) {
        $tier = null;
        foreach ($catalog['shipByHeight'] as $t) if ($i['height'] <= $t['upTo'] + 1e-9) { $tier = $t; break; }
        if (!$tier) reply(422, ['ok' => false, 'error' => 'Shipping is only for carvings ' . feet($catalog['shipMaxFeet']) . ' or less. Please pick a pickup place.']);
        $shipCents += $tier['price'] * 100;
    }
    if ($street === '' || $city === '') reply(422, ['ok' => false, 'error' => 'Please add the street and city for shipping.']);
    if (!in_array($state, SHIP_STATES, true)) reply(422, ['ok' => false, 'error' => 'I ship to the lower 48 states. Please pick your state.']);
    if (!preg_match('/^\d{5}$/', $zip)) reply(422, ['ok' => false, 'error' => 'Please add a 5-digit ZIP code.']);
    $address = "$street, $city, $state $zip";
}
$name = one_line(field('name', 120));
$email = one_line(field('email', 200));
$phone = one_line(field('phone', 40));
$notes = field('notes', 1000);
$code = normalize_code(field('code', 30));
if ($name === '') reply(422, ['ok' => false, 'error' => 'Please add your name.']);
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) reply(422, ['ok' => false, 'error' => 'Please add a valid email for your Square invoice.']);

$base = private_dir();
if ($base === null) reply(500, ['ok' => false, 'error' => 'Could not save the order. Please call or text ' . SITE_PHONE . '.']);
$ip = trim(explode(',', $_SERVER['HTTP_X_FORWARDED_FOR'] ?? $_SERVER['REMOTE_ADDR'] ?? 'unknown')[0]);
$rateFile = $base . '/rate-carve-' . substr(hash('sha256', $ip . 'lcc'), 0, 16) . '.txt';
$recent = array_filter(is_readable($rateFile) ? array_map('intval', file($rateFile, FILE_IGNORE_NEW_LINES)) : [], fn($t) => $t > time() - 3600);
if (count($recent) >= MAX_PER_HOUR) reply(429, ['ok' => false, 'error' => 'Too many orders from here. Please call or text ' . SITE_PHONE . '.']);
$recent[] = time();
@file_put_contents($rateFile, implode("\n", $recent));

$id = 'C' . date('ymd') . '-' . strtoupper(bin2hex(random_bytes(2)));
// ---------- Money (deposit = half the full price; a thank-you code or gift certificate comes off the deposit first) ----------
if ($shipCents) $lines[] = ['name' => 'Shipping (' . count($items) . ' carving' . (count($items) > 1 ? 's' : '') . ', lower 48)', 'cents' => $shipCents];
$full = $carvingsCents - $setCents + $shipCents;
$discount = 0;
$codeLabel = '';
if ($code !== '') {
    $used = use_code($base, $code, $id, $email, $full);
    if (!$used) reply(422, ['ok' => false, 'error' => "That code isn't right or was already used. Check it, or leave the box empty."]);
    $discount = $used['cents'];
    $codeLabel = ($used['kind'] === 'gift' ? 'Gift certificate ' : 'Thank-you code ') . $code;
}
['total' => $total, 'deposit' => $deposit, 'balance' => $balance] = split_payment($full, $discount);
$days = (int)$catalog['readyDays'];
// "about 2 weeks" (same rounding as the order form) and "in 2 weeks" / "in 10 days" for the balance due date.
$readyAbout = 'about ' . max(1, (int)round($days / 7)) . (max(1, (int)round($days / 7)) === 1 ? ' week' : ' weeks');
$dueIn = $days % 7 === 0 ? 'in ' . ($days / 7) . ($days === 7 ? ' week' : ' weeks') : "in $days days";
$secondHalf = $getIt === 'ship' ? 'before it ships' : 'at pickup';

$dir = $base . '/' . date('Y-m-d-His') . '-carving-' . $id;
@mkdir($dir, 0700);

$first = $items[0]['label'];
$title = 'Chainsaw carving: ' . $first . (count($items) > 1 ? ' + ' . (count($items) - 1) . ' more' : '');
$listText = implode("\n", array_map(fn($i) => '- ' . $i['label'] . ' (' . $i['detail'] . '): ' . money($i['cents']), $items));
$getText = GET_IT[$getIt] . ($getIt === 'ship' ? ": $address" : '');
$setText = implode('', array_map(fn($s) => "\n- " . $s['name'] . ': -' . money($s['cents']), $setDiscounts));
// Square order discounts: set discounts first, then the thank-you code / gift certificate.
$squareDiscounts = $setDiscounts;
if ($discount) $squareDiscounts[] = ['name' => $codeLabel, 'cents' => $discount];

// ---------- Square ----------
$cfg = load_config();
$invoiceUrl = null;
$squareNote = 'Square is not connected: send the ' . money($deposit) . ' deposit invoice from Square yourself.';
if ($total === 0) {
    $squareNote = "Paid in full with $codeLabel. No Square invoice needed.";
} elseif ($cfg && function_exists('curl_init')) {
    try {
        $customerId = square_customer($cfg, $id, $name, $email, $phone);
        $inv = square_deposit_invoice(
            $cfg, $id, $customerId, $lines,
            $squareDiscounts ?: null,
            $deposit, $days, $title,
            "Your carving order:\n$listText$setText" . ($shipCents ? "\n- Shipping: " . money($shipCents) : '') . ($discount ? "\n- $codeLabel: -" . money($discount) : '') . "\n\n" . money($deposit) . " deposit now" . ($deposit === 0 ? ' (covered by your gift certificate)' : '') . ", " . money($balance) . " $secondHalf. Ready in $readyAbout. $getText. Thank you! " . SITE_OWNER . ', ' . SITE_PHONE,
            'A reminder: your ' . money($deposit) . ' carving deposit is still open. Your carving gets started once it is paid. Thank you! ' . SITE_OWNER,
            // Shipping address on the Square order, so shipping-label tools that import Square orders pick it up.
            $getIt === 'ship' ? [
                'display_name' => $name, 'email_address' => $email, 'phone_number' => $phone !== '' ? $phone : null,
                'address' => ['address_line_1' => $street, 'locality' => $city, 'administrative_district_level_1' => $state, 'postal_code' => $zip, 'country' => 'US'],
            ] : null
        );
        if (!empty($inv['_shipment_dropped'])) $squareNote = "NOTE: Square would not take the shipping address on this order ({$inv['_shipment_dropped']}); type it into your shipping label by hand.\n";
        else $squareNote = '';
        $invoiceUrl = $inv['public_url'] ?? null;
        $squareNote .= 'Square invoice ' . ($inv['invoice_number'] ?? $inv['id']) . ' sent (deposit ' . money($deposit) . ' due now, ' . money($balance) . " $secondHalf, due $dueIn)." . ($invoiceUrl ? "\nPayment page: $invoiceUrl" : '');
    } catch (Throwable $e) {
        $squareNote = "Square invoice FAILED, send it by hand. ({$e->getMessage()})";
    }
}

// ---------- Save + email the owner ----------
$text = implode("\n", [
    'NEW CARVING ORDER ' . $id, '',
    $listText . $setText,
    $shipCents ? 'Shipping: ' . money($shipCents) : '',
    $discount ? "$codeLabel: -" . money($discount) : '',
    'Total: ' . money($total) . ' (' . money($deposit) . ' deposit, ' . money($balance) . " $secondHalf)",
    "Ready in $readyAbout: by " . date('D M j', strtotime("+$days days")) . '.',
    'Get it: ' . $getText,
    'Notes: ' . ($notes !== '' ? $notes : 'none'),
    '', $squareNote, '',
    '---',
    'Name: ' . $name, 'Email: ' . $email, 'Phone: ' . ($phone !== '' ? $phone : 'not given'),
    'Ordered: ' . date('D M j, Y g:i a T'),
]) . "\n";
$text = preg_replace("/\n{3,}/", "\n\n", $text);
@file_put_contents($dir . '/order.txt', $text);

$headers = ['From: ' . SITE_NAME . ' website <' . SITE_FROM_EMAIL . '>', 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Reply-To: ' . str_replace(['"', '<', '>'], '', $name) . ' <' . $email . '>'];
$subject = '=?UTF-8?B?' . base64_encode('Carving order: ' . $first . (count($items) > 1 ? ' + ' . (count($items) - 1) . ' more' : '') . ' (' . $name . ')') . '?=';
$emailed = site_mail(SITE_TO_EMAIL, $subject, $text, $headers);
@file_put_contents($dir . '/status.txt', ($emailed ? 'emailed' : 'EMAIL FAILED') . ' ' . date('c') . "\n" . $squareNote . "\n");

reply(200, ['ok' => true, 'orderId' => $id, 'invoiceUrl' => $invoiceUrl, 'total' => $total / 100, 'deposit' => $deposit / 100, 'balance' => $balance / 100, 'discount' => $discount / 100, 'secondHalf' => $secondHalf]);
