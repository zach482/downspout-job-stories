export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { bootDisk } = await import("./lib/disk");
  void bootDisk();
}
