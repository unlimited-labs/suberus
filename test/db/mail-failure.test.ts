import { createServer, type AddressInfo, type Socket } from "node:net";
import type * as Nodemailer from "nodemailer";
import { afterAll, beforeEach, expect, it, vi } from "vitest";

/** Lets each test decide how the server treats the command it names. */
let misbehave = new Map<string, (socket: Socket) => void>();
let delivered = 0;

const server = createServer((socket) => {
	socket.on("error", () => {});
	const say = (step: string, reply: string) => {
		const fault = misbehave.get(step);
		if (typeof fault === "function") fault(socket);
		else socket.write(`${reply}\r\n`);
	};
	let inBody = false;
	say("CONNECT", "220 ready");
	socket.on("data", (chunk) => {
		const text = chunk.toString();
		if (inBody) {
			if (!text.endsWith("\r\n.\r\n")) return;
			inBody = false;
			delivered++;
			say("BODY", "250 taken");
			return;
		}
		const step = text.slice(0, 4).toUpperCase();
		if (step === "DATA") inBody = true;
		say(step, step === "DATA" ? "354 go on" : "250 ok");
	});
});
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
// SAFETY: a server listening on a TCP port has an AddressInfo.
const { port } = server.address() as AddressInfo;
afterAll(() => server.close());

vi.doUnmock("@/shared/server/email");
vi.doMock("nodemailer", async (original) => {
	const { default: nodemailer } = await original<typeof Nodemailer>();
	return {
		default: {
			createTransport: (options: object) =>
				nodemailer.createTransport({
					...options,
					host: "127.0.0.1",
					port,
					socketTimeout: 300,
					greetingTimeout: 100,
					maxRequeues: 0,
				} as Nodemailer.TransportOptions),
		},
	};
});
vi.resetModules();
const { classifyMailFailure, sendRawEmail, sendTestEmail } =
	await import("@/shared/server/email");

const send = () =>
	sendRawEmail({ to: "pat@x.org", subject: "Hi", text: "Hi" }).then(
		() => "sent",
		classifyMailFailure,
	);
const silent = () => {};
const hangUp = (socket: Socket) => socket.destroy();

beforeEach(() => {
	misbehave = new Map();
	delivered = 0;
});

it.each([
	["never confirms the mail it took", { BODY: silent }, "uncertain"],
	["hangs up instead of confirming", { BODY: hangUp }, "uncertain"],
	["goes silent over one address", { RCPT: silent }, "unavailable"],
	["hangs up at the hello", { EHLO: hangUp }, "unavailable"],
	["hangs up at the sender", { MAIL: hangUp }, "unavailable"],
	["never greets", { CONNECT: silent }, "unavailable"],
	["hangs up before greeting", { CONNECT: hangUp }, "unavailable"],
	[
		"asks to come back later",
		{ RCPT: (s: Socket) => s.write("421 busy\r\n") },
		"deferred",
	],
	[
		"does not know the address",
		{ RCPT: (s: Socket) => s.write("550 unknown\r\n") },
		"refused",
	],
	["takes the mail", {}, "sent"],
])("a server that %s", async (_, behaviour, outcome) => {
	misbehave = new Map(Object.entries(behaviour));
	expect(await send()).toBe(outcome);
});

it("does not send a test mail twice when the first was not confirmed", async () => {
	misbehave = new Map([["BODY", silent]]);

	await expect(
		sendTestEmail("pat@x.org", "Hi", "Hi", false, {}),
	).rejects.toThrow("Timeout");
	expect(delivered).toBe(1);
});
