export async function formatProgram(code: string) {
  const [prettier, babel, estree] = await Promise.all([
    import("prettier/standalone"),
    import("prettier/plugins/babel"),
    import("prettier/plugins/estree"),
  ]);
  return prettier.format(code, { parser: "babel", plugins: [babel, estree], printWidth: 70 });
}
