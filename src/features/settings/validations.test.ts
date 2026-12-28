import { expect, it } from "vitest";
import { tosContentSchema } from "./validations";

it.each(["", " \n"])("accepts Terms of Service left empty (%j)", (content) => {
	expect(tosContentSchema.parse({ content })).toEqual({ content: "" });
});
