import {readRuntimeUrl, readRuntimeValue} from './runtime-env';

export const environment = {
    production: true,
    keycloakUrl: readRuntimeUrl('keycloakUrl'),
    keycloakRealm: readRuntimeValue('keycloakRealm'),
    keycloakClientId: readRuntimeValue('keycloakClientId'),
    gatewayUrl: readRuntimeUrl('gatewayUrl'),
    cdnUrl: readRuntimeUrl('cdnUrl'),
};
