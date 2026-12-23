import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  getUser: vi.fn(),
  updateUser: vi.fn(),
  createClub: vi.fn(),
  memberships: vi.fn(),
  reset: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: m.getUser, updateUser: m.updateUser },
  }),
}));
vi.mock("@/lib/club-signup", () => ({ createClubFromSignup: m.createClub }));
vi.mock("@/lib/clubs", () => ({ getCoachMemberships: m.memberships }));
vi.mock("@/lib/work-mode", () => ({ resetToDefaultWorkMode: m.reset }));

import { POST } from "@/app/api/account/type/route";

const post = (body: unknown) =>
  POST(
    new Request("https://tenplanner.com/api/account/type", {
      method: "POST",
      body: JSON.stringify(body),
    })
  );
const login = (metadata: Record<string, unknown>) =>
  m.getUser.mockResolvedValue({
    data: { user: { id: "u1", email: "a@b.com", user_metadata: metadata } },
  });

describe("POST /api/account/type", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.updateUser.mockResolvedValue({ error: null });
    m.memberships.mockResolvedValue([]);
    login({ account_type_pending: true });
  });

  it("crea el club solo con el nombre y quita la marca", async () => {
    const res = await post({ type: "club", clubName: "  CT Drive " });
    expect((await res.json()).data.next).toBe("/club");
    expect(m.createClub).toHaveBeenCalledWith({
      id: "u1",
      email: "a@b.com",
      user_metadata: { club_name: "CT Drive" },
    });
    expect(m.updateUser).toHaveBeenCalledWith({
      data: { account_type_pending: null },
    });
  });

  it("un monitor no crea club y va a su panel", async () => {
    const res = await post({ type: "monitor" });
    expect((await res.json()).data.next).toBe("/dashboard");
    expect(m.createClub).not.toHaveBeenCalled();
  });

  it("jugador exige mayoría de edad", async () => {
    expect((await post({ type: "jugador" })).status).toBe(422);
    expect((await post({ type: "jugador", adult: false })).status).toBe(422);
    const res = await post({ type: "jugador", adult: true });
    expect((await res.json()).data.next).toBe("/jugador");
    expect(m.updateUser.mock.calls[0][0].data.account_type).toBe("jugador");
  });

  it("no deja cambiar el tipo a una cuenta que ya lo tiene", async () => {
    login({});
    expect((await post({ type: "club", clubName: "CT Drive" })).status).toBe(409);
    expect(m.createClub).not.toHaveBeenCalled();
  });

  it("un monitor de otro club no crea uno propio", async () => {
    m.memberships.mockResolvedValue([{}]);
    expect((await post({ type: "club", clubName: "CT Drive" })).status).toBe(409);
    expect(m.createClub).not.toHaveBeenCalled();
  });

  it("rechaza un nombre vacío y a quien no ha entrado", async () => {
    expect((await post({ type: "club", clubName: " " })).status).toBe(422);
    m.getUser.mockResolvedValue({ data: { user: null } });
    expect((await post({ type: "monitor" })).status).toBe(401);
  });
});
