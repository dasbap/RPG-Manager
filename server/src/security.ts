const secretFilePatterns = [
  /(^|\/)\.env(?:\..*)?$/i,
  /(^|\/)\.dev\.vars$/i,
  /(^|\/)(?:id_rsa|id_ed25519|credentials(?:\.[^/]*)?)$/i,
  /\.(?:pem|key|p12|pfx)$/i
];

export function isValidRepository(value: string): boolean {
  return /^[A-Za-z0-9_-][A-Za-z0-9_.-]*\/[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(value) && !value.includes("..");
}

export function isSafeRepositoryPath(value: string): boolean {
  if (!value || value.length > 500 || value.startsWith("/") || value.includes("\\") || value.includes("\0")) {
    return false;
  }

  const segments = value.split("/");
  if (segments.some((segment) => !segment || segment === "." || segment === "..")) {
    return false;
  }

  return !secretFilePatterns.some((pattern) => pattern.test(value));
}

export function isWritableBranch(value: string): boolean {
  if (!value || value.length > 240 || value.startsWith("-") || value.includes("..") || value.endsWith(".") || value.endsWith("/")) {
    return false;
  }

  if (/^(?:main|master|prod|production)$/i.test(value)) {
    return false;
  }

  return /^[A-Za-z0-9._/-]+$/.test(value) && !value.split("/").some((part) => !part || part.startsWith(".") || part.endsWith(".lock"));
}

export function matchesBearerToken(header: string | null, expected: string): boolean {
  if (!header || !expected || expected.length < 32 || !header.startsWith("Bearer ")) {
    return false;
  }

  const actualBytes = new TextEncoder().encode(header.slice(7));
  const expectedBytes = new TextEncoder().encode(expected);
  if (actualBytes.length !== expectedBytes.length) {
    return false;
  }

  let difference = 0;
  for (let index = 0; index < actualBytes.length; index += 1) {
    difference |= actualBytes[index] ^ expectedBytes[index];
  }

  return difference === 0;
}

export function encodeGitHubPath(value: string): string {
  return value.split("/").map(encodeURIComponent).join("/");
}
