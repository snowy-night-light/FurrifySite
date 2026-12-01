import RUNTIME_ENV_VARIABLES from './runtime-env.variables.json';

/**
 * Deployment-specific values injected at runtime through `env.js`, so the same build can be deployed anywhere
 * without hardcoded hosts. In Docker the file is written on container start (`docker/40-furrify-env.sh`);
 * for `npm start` it is generated from `.env` / the shell environment (`scripts/write-env.mjs`).
 *
 * `runtime-env.variables.json` is the single list of values and the environment variable each comes from;
 * both scripts read it too, so adding a value there is all that's needed.
 */
export type FurrifyRuntimeEnv = Partial<Record<keyof typeof RUNTIME_ENV_VARIABLES, string>>;

declare global {
    interface Window {
        __FURRIFY_ENV__?: FurrifyRuntimeEnv;
    }
}

export const runtimeEnv: FurrifyRuntimeEnv = (typeof window !== 'undefined' && window.__FURRIFY_ENV__) || {};

const TRAILING_SLASHES = /\/+$/;

/** Reads a runtime value, falling back when it isn't set. */
export const readRuntimeValue = (key: keyof FurrifyRuntimeEnv, fallback = ''): string => {
    const value = runtimeEnv[key]?.trim() || fallback;
    if (!value) {
        console.error(`Missing runtime configuration "${key}". Set ${RUNTIME_ENV_VARIABLES[key]} (it is written to env.js).`);
    }
    return value;
};

/** Like {@link readRuntimeValue}, with trailing slashes dropped so paths can be appended. */
export const readRuntimeUrl = (key: keyof FurrifyRuntimeEnv, fallback = ''): string =>
    readRuntimeValue(key, fallback).replace(TRAILING_SLASHES, '');
