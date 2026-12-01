import {createGatewayUrlPattern} from './app.interceptors';

describe('createGatewayUrlPattern', () => {
    const gateway = 'https://gateway.example.test';
    const pattern = createGatewayUrlPattern(gateway + '/');

    it('matches the gateway and its paths', () => {
        expect(pattern.test(gateway)).toBe(true);
        expect(pattern.test(gateway + '/storage/v1/books?page=0')).toBe(true);
        expect(pattern.test(gateway.toUpperCase() + '/x')).toBe(true);
    });

    it('does not match other hosts or look-alikes', () => {
        expect(pattern.test(gateway + '.evil.org/storage')).toBe(false);
        expect(pattern.test(gateway + '0/storage')).toBe(false);
        expect(pattern.test('https://cdn.example.test/file.jxl')).toBe(false);
        expect(pattern.test('https://example.org/?u=' + gateway)).toBe(false);
    });
});
