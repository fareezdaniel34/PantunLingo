import { useEffect, useState, type FormEvent } from "react";
import DashboardLayout from "../components/DashboardLayout";
import { apiFetch, getUser } from "../auth";

type AdminUser = {
  id: number;
  full_name: string;
  email: string;
  role: "student" | "lecturer" | "admin";
  is_active: number;
  pantun_count: number;
};

type Form = { fullName: string; email: string; role: string; password: string };

const emptyForm: Form = { fullName: "", email: "", role: "student", password: "" };

const roleBadge: Record<string, string> = {
  student: "bg-sky-100 text-sky-700",
  lecturer: "bg-amber-100 text-amber-700",
  admin: "bg-violet-100 text-violet-700",
};

function AdminUsers() {
  const me = getUser();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");

  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [formError, setFormError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);

  async function loadUsers() {
    try {
      setIsLoading(true);
      const response = await apiFetch("/api/admin/users");
      const data = await response.json();

      if (!response.ok || !data.success) {
        setErrorMessage(data.message || "Unable to load users.");
        return;
      }

      setUsers(data.users);
      setErrorMessage("");
    } catch {
      setErrorMessage(
        "Unable to connect to the backend. Make sure the backend server is running on port 5000.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  function flash(text: string) {
    setNotice(text);
    setTimeout(() => setNotice(""), 3000);
  }

  function openCreate() {
    setEditId(null);
    setForm(emptyForm);
    setFormError("");
    setShowForm(true);
  }

  function openEdit(user: AdminUser) {
    setEditId(user.id);
    setForm({ fullName: user.full_name, email: user.email, role: user.role, password: "" });
    setFormError("");
    setShowForm(true);
  }

  async function saveUser(event: FormEvent) {
    event.preventDefault();
    setIsSaving(true);
    setFormError("");

    try {
      const response = await apiFetch(editId ? `/api/admin/users/${editId}` : "/api/admin/users", {
        method: editId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        setFormError(data.message || "Failed to save user.");
        return;
      }

      setShowForm(false);
      flash(data.message);
      loadUsers();
    } catch {
      setFormError("Unable to connect to the backend.");
    } finally {
      setIsSaving(false);
    }
  }

  async function toggleStatus(user: AdminUser) {
    try {
      const response = await apiFetch(`/api/admin/users/${user.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !user.is_active }),
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        setErrorMessage(data.message || "Failed to update status.");
        return;
      }

      setErrorMessage("");
      flash(data.message);
      loadUsers();
    } catch {
      setErrorMessage("Unable to connect to the backend.");
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;

    try {
      const response = await apiFetch(`/api/admin/users/${deleteTarget.id}`, { method: "DELETE" });
      const data = await response.json();

      if (!response.ok || !data.success) {
        setErrorMessage(data.message || "Failed to delete user.");
      } else {
        setErrorMessage("");
        flash(data.message);
        loadUsers();
      }
    } catch {
      setErrorMessage("Unable to connect to the backend.");
    } finally {
      setDeleteTarget(null);
    }
  }

  const filtered = users.filter((user) => {
    const query = search.toLowerCase();
    const matchText =
      user.full_name.toLowerCase().includes(query) || user.email.toLowerCase().includes(query);
    const matchRole = roleFilter === "all" || user.role === roleFilter;
    return matchText && matchRole;
  });

  return (
    <DashboardLayout
      role="Administrator"
      name={me?.fullName ?? "Administrator"}
      title="User Management"
      description="Add, edit, activate or deactivate PantunLingo accounts."
      activeMenu="Users"
    >
      {notice && (
        <div className="mb-6 rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-700">
          {notice}
        </div>
      )}

      {errorMessage && (
        <div className="mb-6 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">
          {errorMessage}
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-3">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name or email..."
            className="w-64 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm outline-none focus:border-violet-500"
          />
          <select
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm outline-none focus:border-violet-500"
          >
            <option value="all">All roles</option>
            <option value="student">Student</option>
            <option value="lecturer">Lecturer</option>
            <option value="admin">Admin</option>
          </select>
        </div>

        <button
          onClick={openCreate}
          className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-violet-700"
        >
          + Add User
        </button>
      </div>

      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="px-5 py-3 font-semibold">Name</th>
              <th className="px-5 py-3 font-semibold">Email</th>
              <th className="px-5 py-3 font-semibold">Role</th>
              <th className="px-5 py-3 font-semibold">Pantun</th>
              <th className="px-5 py-3 font-semibold">Status</th>
              <th className="px-5 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                  Loading…
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                  No users found.
                </td>
              </tr>
            ) : (
              filtered.map((user) => {
                const isMe = me?.id === user.id;

                return (
                  <tr
                    key={user.id}
                    className={`border-t border-slate-100 ${user.is_active ? "text-slate-800" : "bg-slate-50 text-slate-400"}`}
                  >
                    <td className="px-5 py-3 font-semibold">
                      {user.full_name}{" "}
                      {isMe && <span className="text-xs font-normal text-slate-400">(you)</span>}
                    </td>
                    <td className="px-5 py-3">{user.email}</td>
                    <td className="px-5 py-3">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${roleBadge[user.role]}`}
                      >
                        {user.role}
                      </span>
                    </td>
                    <td className="px-5 py-3">{user.pantun_count}</td>
                    <td className="px-5 py-3">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold ${
                          user.is_active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {user.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right">
                      <button
                        onClick={() => openEdit(user)}
                        className="mr-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Edit
                      </button>

                      {!isMe && (
                        <button
                          onClick={() => toggleStatus(user)}
                          className={`mr-2 rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${
                            user.is_active
                              ? "bg-amber-500 hover:bg-amber-600"
                              : "bg-emerald-600 hover:bg-emerald-700"
                          }`}
                        >
                          {user.is_active ? "Deactivate" : "Activate"}
                        </button>
                      )}

                      {!isMe && user.pantun_count === 0 && (
                        <button
                          onClick={() => setDeleteTarget(user)}
                          className="rounded-lg bg-red-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-600"
                        >
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={saveUser} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="mb-4 text-xl font-bold text-slate-900">
              {editId ? "Edit User" : "Add User"}
            </h2>

            {formError && (
              <div className="mb-4 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">
                {formError}
              </div>
            )}

            <label className="mb-1 block text-sm font-semibold text-slate-700">Full Name</label>
            <input
              value={form.fullName}
              onChange={(event) => setForm({ ...form, fullName: event.target.value })}
              className="mb-3 w-full rounded-xl border border-slate-200 px-4 py-2 outline-none focus:border-violet-500"
              required
            />

            <label className="mb-1 block text-sm font-semibold text-slate-700">Email</label>
            <input
              type="email"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
              className="mb-3 w-full rounded-xl border border-slate-200 px-4 py-2 outline-none focus:border-violet-500"
              required
            />

            <label className="mb-1 block text-sm font-semibold text-slate-700">Role</label>
            <select
              value={form.role}
              onChange={(event) => setForm({ ...form, role: event.target.value })}
              className="mb-3 w-full rounded-xl border border-slate-200 px-4 py-2 outline-none focus:border-violet-500"
            >
              <option value="student">Student</option>
              <option value="lecturer">Lecturer</option>
              <option value="admin">Admin</option>
            </select>

            <label className="mb-1 block text-sm font-semibold text-slate-700">
              Password{" "}
              {editId && <span className="font-normal text-slate-400">(leave blank to keep current)</span>}
            </label>
            <input
              type="password"
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              className="mb-6 w-full rounded-xl border border-slate-200 px-4 py-2 outline-none focus:border-violet-500"
              required={!editId}
              minLength={6}
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-xl border border-slate-200 px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-xl bg-violet-600 px-5 py-2 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-50"
              >
                {isSaving ? "Saving…" : "Save"}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="mb-2 text-lg font-bold text-slate-900">Delete user?</h2>
            <p className="mb-6 text-sm text-slate-600">
              <b>{deleteTarget.full_name}</b> will be removed permanently.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-slate-200 px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                className="rounded-xl bg-red-500 px-5 py-2 text-sm font-bold text-white hover:bg-red-600"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}

export default AdminUsers;