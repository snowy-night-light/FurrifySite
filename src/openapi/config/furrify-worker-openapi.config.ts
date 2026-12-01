import { GeneratorConfig } from "ng-openapi";
// @ts-ignore
import { ImplementsInterfacesPlugin } from "../plugins/implements-interfaces.plugin.ts";

const config: GeneratorConfig = {
    input: "./docs/furrify-worker.json",
    output: "../generated/worker",
    clientName: "Worker",
    options: {
        dateType: "Date",
        enumStyle: "enum",
    },
    plugins: [ImplementsInterfacesPlugin],
};

export default config;
