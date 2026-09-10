const { z } = require("zod");

const baseEntrySchema = z.object({
  amount: z.coerce.number().positive("Le montant doit être supérieur à 0."),
  date: z.string().min(1, "La date est obligatoire."),
  reason: z
    .string()
    .trim()
    .min(2, "Le motif doit contenir au moins 2 caractères.")
    .max(200, "Le motif est trop long."),
});

const incomeSchema = baseEntrySchema.extend({
  tpeAmount: z.coerce.number().min(0, "Le montant TPE ne peut pas être négatif.").default(0),
});

const expenseSchema = baseEntrySchema.extend({
  hasInvoice: z.coerce.boolean(),
  category: z.enum(["STANDARD", "EXCEPTIONAL", "AVANCE", "VERSEMENT"]).default("STANDARD"),
  employeeName: z.string().trim().nullable().optional(),
}).refine(data => {
  if (data.category === "AVANCE" && (!data.employeeName || data.employeeName.length < 2)) {
    return false;
  }
  return true;
}, {
  message: "Le nom de l'employé est obligatoire pour une avance.",
  path: ["employeeName"],
});

function parseWithSchema(schema, payload) {
  const result = schema.safeParse(payload);
  if (!result.success) {
    const message = result.error.issues.map((issue) => issue.message).join(" ");
    const error = new Error(message);
    error.statusCode = 400;
    throw error;
  }
  return result.data;
}

module.exports = {
  incomeSchema,
  expenseSchema,
  parseWithSchema,
};
