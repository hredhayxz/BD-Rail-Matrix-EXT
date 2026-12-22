export interface ExtensionManifestShape {
  manifest_version: number;
  name: string;
  version: string;
  permissions?: string[];
  host_permissions?: string[];
  icons?: Record<string, string>;
  action?: {
    default_popup?: string;
    default_icon?: Record<string, string>;
  };
  background?: {
    service_worker?: string;
    scripts?: string[];
    type?: string;
  };
  browser_specific_settings?: {
    gecko?: {
      id: string;
      strict_min_version?: string;
    };
  };
  content_scripts?: Array<{
    matches: string[];
    js: string[];
  }>;
  content_security_policy?: {
    extension_pages?: string;
  };
}

const ALLOWED_PERMISSIONS = new Set(['storage', 'activeTab', 'scripting']);
const ALLOWED_HOSTS = new Set([
  'https://eticket.railway.gov.bd/*',
  'https://railspaapi.shohoz.com/*',
]);
const REQUIRED_ICON_SIZES = ['16', '48', '128'] as const;

export interface ManifestValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateManifestSecurity(
  manifest: ExtensionManifestShape,
): ManifestValidationResult {
  const errors: string[] = [];

  if (manifest.manifest_version !== 3) {
    errors.push('Manifest must target Manifest V3 (manifest_version: 3).');
  }

  if (!manifest.name || manifest.name.trim().length === 0) {
    errors.push('Manifest name must be non-empty.');
  }

  if (!/^\d+\.\d+\.\d+$/.test(manifest.version ?? '')) {
    errors.push('Manifest version must follow semantic versioning (X.Y.Z).');
  }

  const permissions = manifest.permissions ?? [];
  if (permissions.length === 0) {
    errors.push('Manifest must declare required permissions.');
  }
  for (const perm of permissions) {
    if (!ALLOWED_PERMISSIONS.has(perm)) {
      errors.push(`Disallowed permission detected: ${perm}`);
    }
  }

  const hosts = manifest.host_permissions ?? [];
  if (hosts.length !== ALLOWED_HOSTS.size) {
    errors.push('Manifest must declare exact official railway host permissions.');
  }
  for (const host of hosts) {
    if (!ALLOWED_HOSTS.has(host)) {
      errors.push(`Unauthorized external host permission detected: ${host}`);
    }
  }

  for (const size of REQUIRED_ICON_SIZES) {
    if (!manifest.icons?.[size]) {
      errors.push(`Missing required icon size: ${size}`);
    }
  }

  if (!manifest.action?.default_popup) {
    errors.push('Manifest action must specify default_popup.');
  }

  const hasServiceWorker = Boolean(manifest.background?.service_worker);
  const hasBackgroundScripts =
    Array.isArray(manifest.background?.scripts) && manifest.background.scripts.length > 0;
  if (!hasServiceWorker && !hasBackgroundScripts) {
    errors.push('Manifest background must specify a service_worker.');
  }

  const scripts = manifest.content_scripts ?? [];
  if (scripts.length === 0) {
    errors.push('Manifest must register content_scripts for session inspection.');
  }
  for (const entry of scripts) {
    if (
      entry.matches.length === 0 ||
      entry.matches.some((pattern) => pattern !== 'https://eticket.railway.gov.bd/*')
    ) {
      errors.push('Content scripts must only match https://eticket.railway.gov.bd/*.');
    }
  }

  const csp = manifest.content_security_policy?.extension_pages ?? '';
  if (
    !csp.includes("script-src 'self'") ||
    csp.includes('unsafe-eval') ||
    csp.includes('unsafe-inline') ||
    /https?:\/\//i.test(csp)
  ) {
    errors.push(
      'Manifest CSP must enforce strict local-only script-src without unsafe directives.',
    );
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
