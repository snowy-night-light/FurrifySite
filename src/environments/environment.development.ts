import {readRuntimeUrl, readRuntimeValue} from './runtime-env';

export const environment = {
    production: false,
    keycloakUrl: readRuntimeUrl('keycloakUrl'),
    keycloakRealm: readRuntimeValue('keycloakRealm'),
    keycloakClientId: readRuntimeValue('keycloakClientId'),
    gatewayUrl: readRuntimeUrl('gatewayUrl', 'http://localhost:8080'),
    cdnUrl: readRuntimeUrl('cdnUrl', 'http://localhost'),
};
