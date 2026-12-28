export const submissionKeys = {
	all: ["submissions"] as const,
	one: (id: string) => [...submissionKeys.all, id] as const,
};
