export type Key = { pk: string; sk: string }

export const keys = {
  connection: (id: string): Key => ({ pk: `CONN#${id}`, sk: "META" }),
  alias: (id: string, alias: string): Key => ({ pk: `CONN#${id}`, sk: `ALIAS#${alias}` }),
  contact: (id: string, contactId: string): Key => ({
    pk: `CONN#${id}`,
    sk: `CONTACT#${contactId}`,
  }),
  draft: (id: string, draftId: string): Key => ({ pk: `CONN#${id}`, sk: `DRAFT#${draftId}` }),
  number: (phoneNumberId: string): Key => ({ pk: `NUMBER#${phoneNumberId}`, sk: "NUMBER" }),
  grant: (hash: string): Key => ({ pk: `GRANT#${hash}`, sk: "GRANT" }),
  chat: (id: string, contactId: string) => `CHAT#${id}#${contactId}`,
  status: (id: string, messageId: string): Key => ({
    pk: `STATUS#${id}#${messageId}`,
    sk: "STATUS",
  }),
}
