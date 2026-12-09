'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import {
  ActivityIcon,
  LockKeyholeIcon,
  SaveIcon,
  XIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { DataTable, type Column } from '@/components/erp/data-table'
import { PageHeader } from '@/components/erp/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { hasPermission, useCurrentUser, usePermission } from '@/lib/auth/permissions'
import { useSession } from '@/lib/auth/session'
import { sanitizeAuditChanges } from '@/lib/data/audit'
import { repositories, useEntityList } from '@/lib/data/repository'
import { useDb } from '@/lib/data/store'
import { DEMO_PASSWORD } from '@/lib/data/seed'
import type { AuditEvent, Role, User } from '@/lib/data/types'
import { formatDateTime } from '@/lib/format'
import { navGroups } from '@/lib/navigation'

export type UsersSecurityPageKey =
  | 'user-list'
  | 'role-list'
  | 'permission-matrix'
  | 'branch-access'
  | 'login-history'
  | 'activity-logs'

const pageLinks: { key: UsersSecurityPageKey; title: string }[] = [
  { key: 'user-list', title: 'Users' },
  { key: 'role-list', title: 'Roles' },
  { key: 'permission-matrix', title: 'Permission Matrix' },
  { key: 'branch-access', title: 'Branch-wise Access' },
  { key: 'login-history', title: 'Login History' },
  { key: 'activity-logs', title: 'Activity Logs' },
]

const pageTitles: Record<UsersSecurityPageKey, string> = {
  'user-list': 'Users',
  'role-list': 'Roles',
  'permission-matrix': 'Permission Matrix',
  'branch-access': 'Branch-wise Access',
  'login-history': 'Login History',
  'activity-logs': 'Activity Logs',
}

const pageDescriptions: Record<UsersSecurityPageKey, string> = {
  'user-list': 'Manage demo user profiles, company assignments and role membership.',
  'role-list': 'Create roles and define permission patterns for the ERP pages.',
  'permission-matrix': 'Review and override effective page permissions for a selected role.',
  'branch-access': 'Assign accessible companies and default branch context to each user.',
  'login-history': 'Review recorded sign-ins, sign-outs and failed login attempts.',
  'activity-logs': 'Search the client-side audit trail for visible records and user actions.',
}

const selectClassName =
  'border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px]'

function SecurityLayout({ pageKey, children }: { pageKey: UsersSecurityPageKey; children: React.ReactNode }) {
  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title={pageTitles[pageKey]}
        description={pageDescriptions[pageKey]}
        breadcrumbs={[{ label: 'Users & Security', href: '/users-security/user-list' }, { label: pageTitles[pageKey] }]}
      />
      <nav aria-label="Users and security pages" className="flex flex-wrap gap-2">
        {pageLinks.map((item) => (
          <Button
            key={item.key}
            nativeButton={false}
            size="sm"
            variant={item.key === pageKey ? 'default' : 'outline'}
            aria-current={item.key === pageKey ? 'page' : undefined}
            render={<Link href={`/users-security/${item.key}`} />}
          >
            {item.title}
          </Button>
        ))}
      </nav>
      {children}
    </div>
  )
}

function AccessDenied() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Access restricted</CardTitle>
        <CardDescription>Your role does not have permission to view this Users &amp; Security page.</CardDescription>
      </CardHeader>
    </Card>
  )
}

function useAccessibleCompanies() {
  const { user } = useCurrentUser()
  const companies = useEntityList('companies').filter((company) =>
    company.isActive && (user?.roleId === 'role_super_admin' || user?.companyIds.includes(company.id)),
  )
  return companies
}

function useVisibleUsers() {
  const { user } = useCurrentUser()
  const users = useEntityList('users')
  const companies = useAccessibleCompanies()
  const visibleCompanyIds = new Set(companies.map((company) => company.id))
  return user?.roleId === 'role_super_admin'
    ? users
    : users.filter((item) => item.companyIds.some((companyId) => visibleCompanyIds.has(companyId)))
}

function UserListPage() {
  const canView = usePermission('users-security.user-list.view')
  const canCreate = usePermission('users-security.user-list.create')
  const canEdit = usePermission('users-security.user-list.edit')
  const canDelete = usePermission('users-security.user-list.delete')
  const canExport = usePermission('users-security.user-list.export')
  const { user: currentUser } = useCurrentUser()
  const companies = useAccessibleCompanies()
  const allUsers = useEntityList('users')
  const users = useVisibleUsers()
  const roles = useEntityList('roles').filter((role) => role.isActive)
  const branches = useEntityList('branches').filter((branch) => branch.isActive)
  const [formDefaultsInitialized, setFormDefaultsInitialized] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [designation, setDesignation] = useState('')
  const [roleId, setRoleId] = useState('')
  const [companyIds, setCompanyIds] = useState<string[]>([])
  const [defaultCompanyId, setDefaultCompanyId] = useState('')
  const [defaultBranchId, setDefaultBranchId] = useState('all')
  const [error, setError] = useState('')
  const activeDefaultCompany = companyIds.includes(defaultCompanyId) ? defaultCompanyId : companyIds[0] ?? ''
  const availableBranches = branches.filter((branch) => branch.companyId === activeDefaultCompany)

  useEffect(() => {
    if (formDefaultsInitialized || !roles.length || !companies.length) return
    setRoleId(roles[0].id)
    setCompanyIds([companies[0].id])
    setDefaultCompanyId(companies[0].id)
    setFormDefaultsInitialized(true)
  }, [companies, formDefaultsInitialized, roles])

  function resetForm() {
    setEditingId(null)
    setName('')
    setEmail('')
    setPhone('')
    setDesignation('')
    setRoleId(roles[0]?.id ?? '')
    setCompanyIds(companies[0] ? [companies[0].id] : [])
    setDefaultCompanyId(companies[0]?.id ?? '')
    setDefaultBranchId('all')
    setError('')
  }

  function editUser(item: User) {
    if (!canEdit) return
    setEditingId(item.id)
    setName(item.name)
    setEmail(item.email)
    setPhone(item.phone)
    setDesignation(item.designation)
    setRoleId(item.roleId)
    const assigned = item.companyIds.filter((companyId) => companies.some((company) => company.id === companyId))
    setCompanyIds(assigned)
    setDefaultCompanyId(assigned.includes(item.defaultCompanyId) ? item.defaultCompanyId : assigned[0] ?? '')
    setDefaultBranchId(item.defaultBranchId || 'all')
    setError('')
    document.getElementById('user-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function saveUser() {
    if (editingId ? !canEdit : !canCreate) {
      toast.error('You do not have permission to save user records.')
      return
    }
    const normalizedEmail = email.trim().toLowerCase()
    if (!name.trim() || !normalizedEmail || !roleId || !companyIds.length) {
      setError('Name, email, role and at least one company are required.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError('Enter a valid email address.')
      return
    }
    if (allUsers.some((item) => item.id !== editingId && item.email.trim().toLowerCase() === normalizedEmail)) {
      setError('A user with this email address already exists.')
      return
    }
    if (!companies.some((company) => company.id === defaultCompanyId && companyIds.includes(company.id))) {
      setError('Choose a default company from the assigned companies.')
      return
    }
    if (defaultBranchId !== 'all' && !branches.some((branch) => branch.id === defaultBranchId && branch.companyId === defaultCompanyId)) {
      setError('The selected default branch must belong to the default company.')
      return
    }
    const original = allUsers.find((item) => item.id === editingId)
    if (editingId === currentUser?.id && original && (roleId !== original.roleId || !companyIds.includes(useSession.getState().activeCompanyId ?? ''))) {
      setError('You cannot remove your own role or current company access.')
      return
    }

    const changes = {
      name: name.trim(),
      email: normalizedEmail,
      phone: phone.trim(),
      designation: designation.trim(),
      roleId,
      companyIds,
      defaultCompanyId,
      defaultBranchId,
    }
    if (editingId) {
      repositories.users.update(editingId, changes)
      toast.success('User record updated.')
    } else {
      repositories.users.create({ ...changes, demoPassword: DEMO_PASSWORD })
      toast.success('Demo user created. Sign-in uses the workspace demo password.')
    }
    resetForm()
  }

  function toggleActive(item: User) {
    if (!canDelete) {
      toast.error('You do not have permission to change user status.')
      return
    }
    if (item.id === currentUser?.id) {
      toast.error('You cannot deactivate your own account.')
      return
    }
    if (item.isActive && item.roleId === 'role_super_admin' && allUsers.filter((candidate) =>
      candidate.isActive && candidate.roleId === 'role_super_admin',
    ).length <= 1) {
      toast.error('At least one active Super Administrator must remain.')
      return
    }
    if (item.isActive) repositories.users.deactivate(item.id)
    else repositories.users.activate(item.id)
    toast.success(item.isActive ? 'User deactivated.' : 'User activated.')
  }

  const roleNames = new Map(roles.map((role) => [role.id, role.name]))
  const companyNames = new Map(companies.map((company) => [company.id, company.name]))
  const columns: Column<User>[] = [
    { key: 'name', header: 'User', value: (item) => `${item.name} ${item.email}`, sortable: true, cell: (item) => <div><p className="font-medium">{item.name}</p><p className="text-xs text-muted-foreground">{item.email}</p></div> },
    { key: 'role', header: 'Role', value: (item) => roleNames.get(item.roleId) ?? 'Unassigned', sortable: true, cell: (item) => roleNames.get(item.roleId) ?? 'Unassigned' },
    { key: 'companies', header: 'Companies', value: (item) => item.companyIds.map((id) => companyNames.get(id) ?? id).join(', '), cell: (item) => <span className="text-sm">{item.companyIds.map((id) => companyNames.get(id) ?? id).join(', ') || '—'}</span> },
    { key: 'status', header: 'Status', value: (item) => item.isActive ? 'Active' : 'Inactive', cell: (item) => <Badge variant={item.isActive ? 'outline' : 'secondary'}>{item.isActive ? 'Active' : 'Inactive'}</Badge> },
    { key: 'lastLogin', header: 'Last sign-in', value: (item) => item.lastLoginAt ?? '', cell: (item) => formatDateTime(item.lastLoginAt) },
    { key: 'actions', header: 'Actions', cell: (item) => <div className="flex gap-1">{canEdit && <Button size="sm" variant="outline" onClick={() => editUser(item)}>Edit</Button>}{canDelete && <Button size="sm" variant="outline" onClick={() => toggleActive(item)}>{item.isActive ? 'Deactivate' : 'Activate'}</Button>}</div> },
  ]

  if (!canView) return <SecurityLayout pageKey="user-list"><AccessDenied /></SecurityLayout>
  return (
    <SecurityLayout pageKey="user-list">
      <Card id="user-form">
        <CardHeader>
          <CardTitle>{editingId ? 'Edit user' : 'Add user'}</CardTitle>
          <CardDescription>User accounts are browser-local demo profiles. They do not create server identities or send invitations.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Field label="Full name" value={name} onChange={setName} required />
            <Field label="Email address" value={email} onChange={setEmail} type="email" required />
            <Field label="Phone" value={phone} onChange={setPhone} />
            <Field label="Designation" value={designation} onChange={setDesignation} />
            <div className="space-y-1.5">
              <Label htmlFor="user-role">Role <span className="text-destructive">*</span></Label>
              <select id="user-role" className={selectClassName} value={roleId} onChange={(event) => setRoleId(event.target.value)}>
                <option value="">Select role</option>
                {roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="user-default-company">Default company <span className="text-destructive">*</span></Label>
              <select id="user-default-company" className={selectClassName} value={defaultCompanyId} onChange={(event) => { setDefaultCompanyId(event.target.value); setDefaultBranchId('all') }}>
                <option value="">Select company</option>
                {companies.filter((company) => companyIds.includes(company.id)).map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="user-default-branch">Default branch</Label>
              <select id="user-default-branch" className={selectClassName} value={defaultBranchId} onChange={(event) => setDefaultBranchId(event.target.value)}>
                <option value="all">All branches</option>
                {availableBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name} · {branch.city}</option>)}
              </select>
            </div>
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Company access <span className="text-destructive">*</span></legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {companies.map((company) => (
                <label key={company.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={companyIds.includes(company.id)}
                    onChange={(event) => {
                      setCompanyIds((current) => event.target.checked
                        ? [...current, company.id]
                        : current.filter((id) => id !== company.id))
                      if (!event.target.checked && company.id === defaultCompanyId) {
                        const nextCompanyId = companyIds.find((id) => id !== company.id) ?? ''
                        setDefaultCompanyId(nextCompanyId)
                        setDefaultBranchId('all')
                      }
                    }}
                  />
                  {company.name}
                </label>
              ))}
            </div>
          </fieldset>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap gap-2">
            {(editingId ? canEdit : canCreate) && <Button onClick={saveUser}><SaveIcon data-icon="inline-start" />{editingId ? 'Save user' : 'Create user'}</Button>}
            {editingId && <Button variant="outline" onClick={resetForm}><XIcon data-icon="inline-start" />Cancel</Button>}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>User directory</CardTitle><CardDescription>{users.length} user profile(s) available within your company access.</CardDescription></CardHeader>
        <CardContent><DataTable rows={users} columns={columns} exportName={canExport ? 'users' : undefined} searchPlaceholder="Search name, email or role" emptyTitle="No user profiles" /></CardContent>
      </Card>
    </SecurityLayout>
  )
}

function Field({
  label,
  value,
  onChange,
  type = 'text',
  required = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
  required?: boolean
}) {
  const id = `field-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}{required && <span className="text-destructive"> *</span>}</Label>
      <Input id={id} type={type} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  )
}

function RoleListPage() {
  const canView = usePermission('users-security.role-list.view')
  const canCreate = usePermission('users-security.role-list.create')
  const canEdit = usePermission('users-security.role-list.edit')
  const canDelete = usePermission('users-security.role-list.delete')
  const canExport = usePermission('users-security.role-list.export')
  const roles = useEntityList('roles')
  const users = useEntityList('users')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [grantsText, setGrantsText] = useState('')
  const [denialsText, setDenialsText] = useState('')
  const [error, setError] = useState('')

  function resetForm() {
    setEditingId(null)
    setName('')
    setDescription('')
    setGrantsText('')
    setDenialsText('')
    setError('')
  }

  function editRole(role: Role) {
    if (!canEdit || role.id === 'role_super_admin') return
    setEditingId(role.id)
    setName(role.name)
    setDescription(role.description)
    setGrantsText(role.permissions.join('\n'))
    setDenialsText((role.deniedPermissions ?? []).join('\n'))
    setError('')
    document.getElementById('role-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function saveRole() {
    if (editingId ? !canEdit : !canCreate) {
      toast.error('You do not have permission to save roles.')
      return
    }
    if (!name.trim()) {
      setError('Role name is required.')
      return
    }
    if (roles.some((role) => role.id !== editingId && role.name.trim().toLowerCase() === name.trim().toLowerCase())) {
      setError('A role with this name already exists.')
      return
    }
    const permissions = grantsText.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)
    const deniedPermissions = denialsText.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)
    const invalidPatterns = [...permissions, ...deniedPermissions].filter((pattern) =>
      pattern !== '*' && !/^[a-z0-9*-]+\.[a-z0-9*-]+\.[a-z0-9*-]+$/i.test(pattern),
    )
    if (invalidPatterns.length) {
      setError(`Invalid permission pattern: ${invalidPatterns[0]}. Use module.page.action or * wildcards.`)
      return
    }
    const values = { name: name.trim(), description: description.trim(), permissions, deniedPermissions }
    if (editingId) repositories.roles.update(editingId, values)
    else repositories.roles.create(values)
    toast.success(editingId ? 'Role updated.' : 'Role created.')
    resetForm()
  }

  function toggleRole(role: Role) {
    if (!canDelete || role.id === 'role_super_admin') return
    if (role.isActive && users.some((user) => user.isActive && user.roleId === role.id)) {
      toast.error('Move active users to another role before deactivating this role.')
      return
    }
    if (role.isActive) repositories.roles.deactivate(role.id)
    else repositories.roles.activate(role.id)
    toast.success(role.isActive ? 'Role deactivated.' : 'Role activated.')
  }

  const columns: Column<Role>[] = [
    { key: 'name', header: 'Role', value: (role) => role.name, sortable: true, cell: (role) => <div><p className="font-medium">{role.name}</p><p className="max-w-md truncate text-xs text-muted-foreground">{role.description || 'No description'}</p></div> },
    { key: 'users', header: 'Active users', value: (role) => users.filter((user) => user.isActive && user.roleId === role.id).length, sortable: true, cell: (role) => users.filter((user) => user.isActive && user.roleId === role.id).length },
    { key: 'permissions', header: 'Permission rules', value: (role) => role.permissions.length + (role.deniedPermissions?.length ?? 0), cell: (role) => <span>{role.permissions.length} grant · {role.deniedPermissions?.length ?? 0} deny</span> },
    { key: 'status', header: 'Status', value: (role) => role.isActive ? 'Active' : 'Inactive', cell: (role) => <Badge variant={role.isActive ? 'outline' : 'secondary'}>{role.isActive ? 'Active' : 'Inactive'}</Badge> },
    { key: 'actions', header: 'Actions', cell: (role) => <div className="flex gap-1">{canEdit && role.id !== 'role_super_admin' && <Button size="sm" variant="outline" onClick={() => editRole(role)}>Edit</Button>}{canDelete && role.id !== 'role_super_admin' && <Button size="sm" variant="outline" onClick={() => toggleRole(role)}>{role.isActive ? 'Deactivate' : 'Activate'}</Button>}</div> },
  ]

  if (!canView) return <SecurityLayout pageKey="role-list"><AccessDenied /></SecurityLayout>
  return (
    <SecurityLayout pageKey="role-list">
      <Card id="role-form">
        <CardHeader>
          <CardTitle>{editingId ? 'Edit role' : 'Create role'}</CardTitle>
          <CardDescription>Grant patterns use module.page.action. More-specific permission rules override broad rules; a matching deny wins when specificity is equal.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Role name" value={name} onChange={setName} required />
            <Field label="Description" value={description} onChange={setDescription} />
            <div className="space-y-1.5">
              <Label htmlFor="role-grants">Grant patterns</Label>
              <Textarea id="role-grants" value={grantsText} onChange={(event) => setGrantsText(event.target.value)} placeholder={'users-security.user-list.view\nreports.*.export'} className="min-h-28 font-mono text-xs" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="role-denials">Deny patterns (optional)</Label>
              <Textarea id="role-denials" value={denialsText} onChange={(event) => setDenialsText(event.target.value)} placeholder="users-security.user-list.delete" className="min-h-28 font-mono text-xs" />
            </div>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap gap-2">
            {(editingId ? canEdit : canCreate) && <Button onClick={saveRole}><SaveIcon data-icon="inline-start" />{editingId ? 'Save role' : 'Create role'}</Button>}
            {editingId && <Button variant="outline" onClick={resetForm}><XIcon data-icon="inline-start" />Cancel</Button>}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Role directory</CardTitle><CardDescription>Super Administrator is protected to prevent locking the workspace out.</CardDescription></CardHeader>
        <CardContent><DataTable rows={roles} columns={columns} exportName={canExport ? 'roles' : undefined} searchPlaceholder="Search roles" emptyTitle="No roles configured" /></CardContent>
      </Card>
    </SecurityLayout>
  )
}

function PermissionMatrixPage() {
  const canView = usePermission('users-security.permission-matrix.view')
  const canEdit = usePermission('users-security.permission-matrix.edit')
  const roles = useEntityList('roles').filter((role) => role.isActive)
  const [roleId, setRoleId] = useState(roles[0]?.id ?? '')
  const [moduleKey, setModuleKey] = useState(navGroups[0]?.key ?? '')
  const role = roles.find((item) => item.id === roleId)
  const group = navGroups.find((item) => item.key === moduleKey)
  const actions = ['view', 'create', 'edit', 'delete', 'approve', 'reject', 'export', 'print'] as const
  const updatePermission = (key: string, enabled: boolean) => {
    if (!role || !canEdit || role.id === 'role_super_admin') return
    const deniedPermissions = new Set(role.deniedPermissions ?? [])
    const permissions = new Set(role.permissions)
    if (enabled) {
      deniedPermissions.delete(key)
      permissions.add(key)
    } else {
      deniedPermissions.add(key)
    }
    repositories.roles.update(role.id, {
      permissions: [...permissions],
      deniedPermissions: [...deniedPermissions],
    })
  }

  if (!canView) return <SecurityLayout pageKey="permission-matrix"><AccessDenied /></SecurityLayout>
  return (
    <SecurityLayout pageKey="permission-matrix">
      <Card>
        <CardHeader>
          <CardTitle>Role permission matrix</CardTitle>
          <CardDescription>Specific grants can open a permission within a broad deny; specific denies can restrict a broad grant. A more-specific rule takes precedence.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="matrix-role">Role</Label>
              <select id="matrix-role" className={selectClassName} value={roleId} onChange={(event) => setRoleId(event.target.value)}>
                {roles.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="matrix-module">Module</Label>
              <select id="matrix-module" className={selectClassName} value={moduleKey} onChange={(event) => setModuleKey(event.target.value)}>
                {navGroups.map((item) => <option key={item.key} value={item.key}>{item.key}</option>)}
              </select>
            </div>
          </div>
          {!canEdit && <p className="text-sm text-muted-foreground">You can review permissions but cannot change them.</p>}
          {role?.id === 'role_super_admin' && <p className="text-sm text-warning">Super Administrator permissions are locked.</p>}
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full min-w-190 text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th scope="col" className="px-3 py-2 text-left font-medium">Page</th>
                  {actions.map((action) => <th key={action} scope="col" className="px-2 py-2 text-center font-medium capitalize">{action}</th>)}
                </tr>
              </thead>
              <tbody>
                {(group?.items ?? []).map((item) => (
                  <tr key={item.key} className="border-t">
                    <th scope="row" className="px-3 py-2 text-left font-medium">{item.labelKey.split('.').at(-1)?.replace(/-/g, ' ')}</th>
                    {actions.map((action) => {
                      const key = `${moduleKey}.${item.key}.${action}`
                      const checked = Boolean(role && hasRolePermission(role, key))
                      return (
                        <td key={action} className="px-2 py-2 text-center">
                          <input
                            type="checkbox"
                            aria-label={`${item.key} ${action}`}
                            checked={checked}
                            disabled={!canEdit || role?.id === 'role_super_admin'}
                            onChange={(event) => updatePermission(key, event.target.checked)}
                          />
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">Changes update the selected role immediately and are saved to the local demo store.</p>
        </CardContent>
      </Card>
    </SecurityLayout>
  )
}

function hasRolePermission(role: Role, key: string) {
  return hasPermission(role.permissions, key, role.deniedPermissions ?? [])
}

function BranchAccessPage() {
  const canView = usePermission('users-security.branch-access.view')
  const canEdit = usePermission('users-security.branch-access.edit')
  const canExport = usePermission('users-security.branch-access.export')
  const visibleUsers = useVisibleUsers()
  const companies = useAccessibleCompanies()
  const allBranches = useEntityList('branches')
  const [selectedId, setSelectedId] = useState('')
  const selected = visibleUsers.find((item) => item.id === selectedId)
  const [companyIds, setCompanyIds] = useState<string[] | null>(null)
  const [defaultCompanyId, setDefaultCompanyId] = useState('')
  const [defaultBranchId, setDefaultBranchId] = useState('all')
  const selectedCompanyIds = companyIds ?? selected?.companyIds.filter((id) => companies.some((company) => company.id === id)) ?? []
  const currentDefaultCompany = selectedCompanyIds.includes(defaultCompanyId)
    ? defaultCompanyId
    : selectedCompanyIds.includes(selected?.defaultCompanyId ?? '')
      ? selected?.defaultCompanyId ?? ''
      : selectedCompanyIds[0] ?? ''
  const branchOptions = allBranches.filter((branch) => branch.isActive && branch.companyId === currentDefaultCompany)

  useEffect(() => {
    if (selectedId || !visibleUsers.length) return
    const first = visibleUsers[0]
    setSelectedId(first.id)
    setDefaultCompanyId(first.defaultCompanyId)
    setDefaultBranchId(first.defaultBranchId || 'all')
  }, [selectedId, visibleUsers])

  function chooseUser(id: string) {
    const next = visibleUsers.find((item) => item.id === id)
    setSelectedId(id)
    setCompanyIds(null)
    setDefaultCompanyId(next?.defaultCompanyId ?? '')
    setDefaultBranchId(next?.defaultBranchId ?? 'all')
  }

  function saveAccess() {
    if (!canEdit || !selected) {
      toast.error('You do not have permission to update branch access.')
      return
    }
    if (!selectedCompanyIds.length) {
      toast.error('Assign at least one company.')
      return
    }
    const selectedDefault = selectedCompanyIds.includes(defaultCompanyId) ? defaultCompanyId : selectedCompanyIds[0]
    if (defaultBranchId !== 'all' && !branchOptions.some((branch) => branch.id === defaultBranchId)) {
      toast.error('Choose a branch belonging to the default company.')
      return
    }
    repositories.users.update(selected.id, {
      companyIds: selectedCompanyIds,
      defaultCompanyId: selectedDefault,
      defaultBranchId,
    })
    setCompanyIds(null)
    toast.success('Company and branch access updated.')
  }

  if (!canView) return <SecurityLayout pageKey="branch-access"><AccessDenied /></SecurityLayout>
  return (
    <SecurityLayout pageKey="branch-access">
      <Card>
        <CardHeader>
          <CardTitle>User access assignment</CardTitle>
          <CardDescription>This demo model stores company memberships plus one default branch; it does not support a separate branch allow-list per company.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="max-w-xl space-y-1.5">
            <Label htmlFor="access-user">User</Label>
            <select id="access-user" className={selectClassName} value={selectedId} onChange={(event) => chooseUser(event.target.value)}>
              {visibleUsers.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.email}</option>)}
            </select>
          </div>
          {selected ? (
            <>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Company access</legend>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {companies.map((company) => (
                    <label key={company.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={selectedCompanyIds.includes(company.id)}
                        disabled={!canEdit}
                        onChange={(event) => {
                          const next = event.target.checked
                            ? [...selectedCompanyIds, company.id]
                            : selectedCompanyIds.filter((id) => id !== company.id)
                          setCompanyIds(next)
                          if (!next.includes(defaultCompanyId)) setDefaultCompanyId(next[0] ?? '')
                        }}
                      />
                      {company.name}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="access-default-company">Default company</Label>
                  <select id="access-default-company" className={selectClassName} value={currentDefaultCompany} disabled={!canEdit} onChange={(event) => { setDefaultCompanyId(event.target.value); setDefaultBranchId('all') }}>
                    {companies.filter((company) => selectedCompanyIds.includes(company.id)).map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="access-default-branch">Default branch</Label>
                  <select id="access-default-branch" className={selectClassName} value={defaultBranchId} disabled={!canEdit} onChange={(event) => setDefaultBranchId(event.target.value)}>
                    <option value="all">All branches</option>
                    {branchOptions.map((branch) => <option key={branch.id} value={branch.id}>{branch.name} · {branch.city}</option>)}
                  </select>
                </div>
              </div>
              {canEdit && <Button onClick={saveAccess}><SaveIcon data-icon="inline-start" />Save access</Button>}
            </>
          ) : <p className="text-sm text-muted-foreground">No user records are visible in your company scope.</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Access overview</CardTitle><CardDescription>Current user-to-company and default branch assignments.</CardDescription></CardHeader>
        <CardContent>
          <DataTable
            rows={visibleUsers}
            columns={[
              { key: 'name', header: 'User', value: (item) => item.name, sortable: true, cell: (item) => item.name },
              { key: 'companies', header: 'Assigned companies', value: (item) => item.companyIds.join(', '), cell: (item) => item.companyIds.map((id) => companies.find((company) => company.id === id)?.name ?? id).join(', ') },
              { key: 'defaultCompany', header: 'Default company', value: (item) => companies.find((company) => company.id === item.defaultCompanyId)?.name ?? '', cell: (item) => companies.find((company) => company.id === item.defaultCompanyId)?.name ?? '—' },
              { key: 'branch', header: 'Default branch', value: (item) => allBranches.find((branch) => branch.id === item.defaultBranchId)?.name ?? (item.defaultBranchId === 'all' ? 'All branches' : ''), cell: (item) => allBranches.find((branch) => branch.id === item.defaultBranchId)?.name ?? (item.defaultBranchId === 'all' ? 'All branches' : '—') },
              { key: 'status', header: 'Status', value: (item) => item.isActive ? 'Active' : 'Inactive', cell: (item) => <Badge variant={item.isActive ? 'outline' : 'secondary'}>{item.isActive ? 'Active' : 'Inactive'}</Badge> },
            ]}
            exportName={canExport ? 'branch-access' : undefined}
            searchPlaceholder="Search users and company IDs"
          />
        </CardContent>
      </Card>
    </SecurityLayout>
  )
}

interface AuditRow {
  id: string
  at: string
  actor: string
  event: string
  entity: string
  record: string
  details: string
}

function visibleAuditEvents(events: AuditEvent[], currentUser: User | null): AuditEvent[] {
  if (!currentUser) return []
  if (currentUser.roleId === 'role_super_admin') return events
  const db = useDb.getState().data
  return events.filter((event) => {
    if (event.entity === 'authentication' || event.entity === 'users') {
      const subject = db.users.find((item) => item.id === event.recordId)
      return Boolean(subject?.companyIds.some((companyId) => currentUser.companyIds.includes(companyId)))
    }
    const branchCompany = new Map(db.branches.map((branch) => [branch.id, branch.companyId]))
    for (const [entityKey, records] of Object.entries(db)) {
      if (!Array.isArray(records)) continue
      const record = records.find((item) => item && typeof item === 'object' && 'id' in item && item.id === event.recordId) as
        | { companyId?: string; branchId?: string; companyIds?: string[] }
        | undefined
      if (!record) continue
      if (entityKey === 'companies') return currentUser.companyIds.includes(event.recordId)
      if (record.companyId) return currentUser.companyIds.includes(record.companyId)
      if (record.branchId) return currentUser.companyIds.includes(branchCompany.get(record.branchId) ?? '')
      if (record.companyIds) return record.companyIds.some((companyId) => currentUser.companyIds.includes(companyId))
    }
    return false
  })
}

function auditRows(events: AuditEvent[]): AuditRow[] {
  return events.map((event) => {
    const changes = sanitizeAuditChanges(event.changes)
    const details = changes ? Object.keys(changes).join(', ') : ''
    return {
      id: event.id,
      at: event.at,
      actor: event.actor,
      event: event.action,
      entity: event.entity,
      record: event.recordId,
      details: details || '—',
    }
  })
}

function LoginHistoryPage() {
  const canView = usePermission('users-security.login-history.view')
  const canExport = usePermission('users-security.login-history.export')
  const { user } = useCurrentUser()
  const audit = useDb((state) => state.audit)
  const events = visibleAuditEvents(audit, user).filter((event) =>
    event.action === 'login'
    || event.action === 'logout'
    || event.action === 'login-failed'
    || event.action === 'login-locked',
  )
  const rows = auditRows(events)
  const columns: Column<AuditRow>[] = [
    { key: 'at', header: 'Date & time', value: (row) => row.at, sortable: true, cell: (row) => formatDateTime(row.at) },
    { key: 'actor', header: 'Account', value: (row) => row.actor, sortable: true, cell: (row) => row.actor },
    { key: 'event', header: 'Event', value: (row) => row.event, sortable: true, cell: (row) => <Badge variant={row.event === 'login-failed' || row.event === 'login-locked' ? 'destructive' : 'outline'}>{row.event}</Badge> },
    { key: 'entity', header: 'Source', value: (row) => row.entity, cell: (row) => row.entity === 'authentication' ? 'Authentication' : 'User session' },
    { key: 'record', header: 'User ID', value: (row) => row.record, cell: (row) => row.record },
  ]

  if (!canView) return <SecurityLayout pageKey="login-history"><AccessDenied /></SecurityLayout>
  return (
    <SecurityLayout pageKey="login-history">
      <Card>
        <CardHeader className="flex flex-row items-start gap-3">
          <LockKeyholeIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
          <div className="space-y-1">
            <CardTitle>Sign-in activity</CardTitle>
            <CardDescription>Shows only events currently recorded in the local audit store. This is demo history, not an immutable server security log.</CardDescription>
          </div>
        </CardHeader>
        <CardContent><DataTable rows={rows} columns={columns} exportName={canExport ? 'login-history' : undefined} searchPlaceholder="Search account, event or user ID" emptyTitle="No sign-in events" emptyDescription="Successful and failed sign-ins will appear here when recorded." /></CardContent>
      </Card>
    </SecurityLayout>
  )
}

function ActivityLogsPage() {
  const canView = usePermission('users-security.activity-logs.view')
  const canExport = usePermission('users-security.activity-logs.export')
  const { user } = useCurrentUser()
  const audit = useDb((state) => state.audit)
  const rows = auditRows(visibleAuditEvents(audit, user))
  const columns: Column<AuditRow>[] = [
    { key: 'at', header: 'Date & time', value: (row) => row.at, sortable: true, cell: (row) => formatDateTime(row.at) },
    { key: 'actor', header: 'Actor', value: (row) => row.actor, sortable: true, cell: (row) => row.actor },
    { key: 'event', header: 'Action', value: (row) => row.event, sortable: true, cell: (row) => <Badge variant="outline">{row.event}</Badge> },
    { key: 'entity', header: 'Entity', value: (row) => row.entity, sortable: true, cell: (row) => row.entity },
    { key: 'record', header: 'Record ID', value: (row) => row.record, cell: (row) => <span className="font-mono text-xs">{row.record}</span> },
    { key: 'details', header: 'Changed fields', value: (row) => row.details, cell: (row) => <span className="text-sm text-muted-foreground">{row.details}</span> },
  ]

  if (!canView) return <SecurityLayout pageKey="activity-logs"><AccessDenied /></SecurityLayout>
  return (
    <SecurityLayout pageKey="activity-logs">
      <Card>
        <CardHeader className="flex flex-row items-start gap-3">
          <ActivityIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
          <div className="space-y-1">
            <CardTitle>Recorded activity</CardTitle>
            <CardDescription>Field values are intentionally omitted; only sanitized changed-field names are displayed or exported.</CardDescription>
          </div>
        </CardHeader>
        <CardContent><DataTable rows={rows} columns={columns} exportName={canExport ? 'activity-logs' : undefined} searchPlaceholder="Search actor, action, entity or record ID" emptyTitle="No activity recorded" /></CardContent>
      </Card>
    </SecurityLayout>
  )
}

export function UsersSecurityPages({ pageKey }: { pageKey: UsersSecurityPageKey }) {
  if (pageKey === 'user-list') return <UserListPage />
  if (pageKey === 'role-list') return <RoleListPage />
  if (pageKey === 'permission-matrix') return <PermissionMatrixPage />
  if (pageKey === 'branch-access') return <BranchAccessPage />
  if (pageKey === 'login-history') return <LoginHistoryPage />
  return <ActivityLogsPage />
}
