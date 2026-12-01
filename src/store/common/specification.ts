export enum SpecOperator {
    EQUALS = "=", NOT_EQUALS = "!=", GREATER = ">", GREATER_EQUALS = ">=", LESSER = "<", LESSER_EQUALS = "<=", EQUALS_IGNORE_CASE = "=^", NOT_EQUALS_IGNORE_CASE = "!=^", LIKE = 'like', NOT_LIKE = '!like', LIKE_IGNORE_CASE = 'like^', NOT_LIKE_IGNORE_CASE = '!like^'
}

export enum SpecConnector {
    AND = "&&", OR = "||"
}

export interface SpecCondition {
    field: string;
    operator: SpecOperator;
    value: string | number | boolean | null;
}

export interface SpecGroup {
    connector: SpecConnector;
    conditions: EntitySpecification[];
}

export type EntitySpecification = SpecCondition | SpecGroup;

const isSpecGroup = (spec: EntitySpecification): spec is SpecGroup => {
    return "connector" in spec && "conditions" in spec;
};

export const buildSpecString = (spec: EntitySpecification): string | undefined => {
    if (!spec) {
        return undefined;
    }
    if (isSpecGroup(spec)) {
        if (spec.conditions.length === 0) {
            return undefined;
        }

        const groupString = spec.conditions
            .map((condition) => buildSpecString(condition))
            .filter((str) => str !== undefined)
            .join(` ${spec.connector} `);

        return spec.conditions.length > 1 ? `(${groupString})` : groupString;
    } else {
        return `(${spec.field} ${spec.operator} ${spec.value})`;
    }
};

export const SPEC_HEADER = 'Furrify-Spec';

/**
 * Encodes a specification string as unpadded base64url so it is safe to send as an HTTP header value.
 * Input is UTF-8 encoded first, so non-Latin1 characters (e.g. in search text) don't break btoa.
 */
export const encodeSpecString = (specString: string): string => {
    const bytes = new TextEncoder().encode(specString);
    let binary = '';
    bytes.forEach(b => binary += String.fromCharCode(b));
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
