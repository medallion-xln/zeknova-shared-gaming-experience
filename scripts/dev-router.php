<?php
// PHP's development server ignores .htaccess. Mirror the same private
// checkpoint and non-runtime path boundaries as Apache, including symlinks.
$repo = realpath(__DIR__ . '/..');
$rawFile = (string)($_SERVER['SCRIPT_FILENAME'] ?? '');
$uriPath = (string)(parse_url((string)($_SERVER['REQUEST_URI'] ?? ''), PHP_URL_PATH) ?: '');
$file = $rawFile !== '' ? realpath($rawFile) : false;

if ($repo) {
    $blockedDirs = ['data', '.git', '.github', '.local', 'assets/source-art'];
    if ($file) {
        foreach ($blockedDirs as $dir) {
            $root = realpath($repo . '/' . $dir);
            if ($root && ($file === $root || str_starts_with($file, $root . DIRECTORY_SEPARATOR))) {
                http_response_code(404);
                return true;
            }
        }
    }
    // Also catch requests targeting dotfiles/dirs that may not resolve via realpath.
    if (preg_match('#^/(?:[^/]+/)?(?:data|\.git|\.github|\.local|assets/source-art)(?:/|$)#i', $uriPath)
        || preg_match('#(?:^|/)\.env(?:\.[^/]*)?$#i', $uriPath)
        || preg_match('#\.blend1?$#i', $uriPath)
        || preg_match('#\.sqlite(?:-(?:wal|shm))?$#i', $uriPath)) {
        http_response_code(404);
        return true;
    }
}
return false;
