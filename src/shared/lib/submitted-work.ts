/**
 * An invited talk is a placeholder owned by the organizer who added it, not work
 * they submitted: leave it out wherever a person's submissions are counted or named.
 */
export const notInvited = { type: { not: "INVITED" } } as const;
