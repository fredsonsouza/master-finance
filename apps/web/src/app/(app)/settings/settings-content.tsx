'use client'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { Department } from '@/http/departments'
import type { Category } from '@/http/get-categories'
import type { Sector } from '@/http/get-sectors'
import type { Unit } from '@/http/get-units'
import type { User, UserPagination } from '@/http/get-users'
import type { SefazCertificatesResponse } from '@/http/sefaz'
import {
  DEPARTMENT_TYPE_LABELS,
  type DepartmentType,
  type Permission,
  ROLE_LABELS,
  type Role,
  getPermissionLabel,
} from '@/lib/permissions'
import {
  Briefcase,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  Search,
  Shield,
  Tag,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  createDepartmentAction,
  deleteDepartmentAction,
  deleteSectorAction,
  deleteUnitAction,
  deleteUserAction,
  fetchUsersAction,
  updateDepartmentAction,
} from './actions'
import { CreateCategoryDialog } from './create-category-dialog'
import { CreateSectorDialog } from './create-sector-dialog'
import { CreateUnitDialog } from './create-unit-dialog'
import { CreateUserDialog } from './create-user-dialog'
import { ResetPasswordDialog } from './reset-password-dialog'
import { SefazCertificatesPanel } from './sefaz-certificates-panel'
import { UpdateCategoryDialog } from './update-category-dialog'
import { UpdateSectorDialog } from './update-sector-dialog'
import { UpdateUnitDialog } from './update-unit-dialog'
import { UpdateUserDialog } from './update-user-dialog'

interface SettingsContentProps {
  users: User[]
  userPagination?: UserPagination
  units: Unit[]
  sectors: Sector[]
  departments: Department[]
  categories?: Category[]
  activeUnitId: string | null
  currentUserRole: Role
  currentUserPermissions: Permission[]
  canManageUsers: boolean
  canManageStructure: boolean
  canManageDepartments: boolean
  canManageSefaz?: boolean
  sefazData?: SefazCertificatesResponse
}

const DEPARTMENT_TYPE_BADGE_CLASSES: Record<DepartmentType, string> = {
  GENERAL:
    'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700',
  RECEPTION:
    'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30',
  COLLECTION:
    'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
}

export function SettingsContent({
  users,
  userPagination,
  units,
  sectors,
  departments,
  categories = [],
  activeUnitId,
  currentUserRole,
  currentUserPermissions,
  canManageUsers,
  canManageStructure,
  canManageDepartments,
  canManageSefaz = false,
  sefazData = { encryptionKeyConfigured: false, certificates: [] },
}: SettingsContentProps) {
  const router = useRouter()
  const isAdmin = currentUserRole === 'ADMIN'
  const showSefazTab = isAdmin || canManageSefaz

  const defaultTab = canManageUsers
    ? 'users'
    : canManageDepartments
      ? 'departments'
      : canManageStructure
        ? 'units'
        : showSefazTab
          ? 'sefaz'
          : 'units'

  const [usersState, setUsersState] = useState<User[]>(users)
  const [userPaginationState, setUserPaginationState] =
    useState<UserPagination>(
      userPagination || {
        page: 1,
        perPage: 20,
        totalCount: users.length,
        totalPages: Math.ceil(users.length / 20) || 1,
      }
    )

  const [searchUsers, setSearchUsers] = useState('')
  const [activeUserSearch, setActiveUserSearch] = useState('')
  const [selectedRoleFilter, setSelectedRoleFilter] = useState('')
  const [selectedUnitFilter, setSelectedUnitFilter] = useState('')
  const [isLoadingUsers, setIsLoadingUsers] = useState(false)
  const [expandedPermissions, setExpandedPermissions] = useState<
    Record<string, boolean>
  >({})

  function togglePermissions(userId: string) {
    setExpandedPermissions((prev) => ({
      ...prev,
      [userId]: !prev[userId],
    }))
  }

  const [searchDepartments, setSearchDepartments] = useState('')
  const [searchUnits, setSearchUnits] = useState('')
  const [searchSectors, setSearchSectors] = useState('')
  const [searchCategories, setSearchCategories] = useState('')

  const [editingUser, setEditingUser] = useState<User | null>(null)
  const [deletingUser, setDeletingUser] = useState<User | null>(null)
  const [resettingPasswordUser, setResettingPasswordUser] =
    useState<User | null>(null)

  const [isDepartmentDialogOpen, setIsDepartmentDialogOpen] = useState(false)
  const [editingDepartment, setEditingDepartment] = useState<Department | null>(
    null
  )
  const [deptName, setDeptName] = useState('')
  const [deptType, setDeptType] = useState<DepartmentType>('GENERAL')
  const [deptSeparatePodium, setDeptSeparatePodium] = useState(false)
  const [deptUnitIds, setDeptUnitIds] = useState<string[]>([])
  const [isSavingDepartment, setIsSavingDepartment] = useState(false)
  const [deletingDepartment, setDeletingDepartment] =
    useState<Department | null>(null)

  const [editingUnit, setEditingUnit] = useState<Unit | null>(null)
  const [deletingUnit, setDeletingUnit] = useState<Unit | null>(null)

  const [editingSector, setEditingSector] = useState<Sector | null>(null)
  const [deletingSector, setDeletingSector] = useState<Sector | null>(null)

  const [editingCategory, setEditingCategory] = useState<Category | null>(null)

  const [isDeleting, setIsDeleting] = useState(false)

  const filteredDepartments = departments.filter((d) =>
    d.name.toLowerCase().includes(searchDepartments.toLowerCase())
  )

  const filteredCategories = categories.filter((category) =>
    category.name.toLowerCase().includes(searchCategories.toLowerCase())
  )

  const filteredUnits = units.filter((u) =>
    u.name.toLowerCase().includes(searchUnits.toLowerCase())
  )

  const filteredSectors = sectors.filter((s) =>
    s.name.toLowerCase().includes(searchSectors.toLowerCase())
  )

  async function loadUsersPage(
    page: number,
    search = activeUserSearch,
    role = selectedRoleFilter,
    unitId = selectedUnitFilter
  ) {
    setIsLoadingUsers(true)
    const res = await fetchUsersAction({
      page,
      perPage: userPaginationState.perPage || 20,
      search: search || undefined,
      role: role || undefined,
      unitId: unitId || undefined,
    })

    if (res.success && res.data) {
      setUsersState(res.data.users)
      setUserPaginationState(res.data.pagination)
    } else {
      toast.error('Erro ao carregar lista de usuários.')
    }
    setIsLoadingUsers(false)
  }

  async function handleUserSearchSubmit(e: React.FormEvent) {
    e.preventDefault()
    setActiveUserSearch(searchUsers.trim())
    await loadUsersPage(
      1,
      searchUsers.trim(),
      selectedRoleFilter,
      selectedUnitFilter
    )
  }

  async function handleRoleFilterChange(role: string) {
    setSelectedRoleFilter(role)
    await loadUsersPage(1, activeUserSearch, role, selectedUnitFilter)
  }

  async function handleUnitFilterChange(unitId: string) {
    setSelectedUnitFilter(unitId)
    await loadUsersPage(1, activeUserSearch, selectedRoleFilter, unitId)
  }

  async function handleClearUserFilters() {
    setSearchUsers('')
    setActiveUserSearch('')
    setSelectedRoleFilter('')
    setSelectedUnitFilter('')
    await loadUsersPage(1, '', '', '')
  }

  function openCreateDepartment() {
    setEditingDepartment(null)
    setDeptName('')
    setDeptType('GENERAL')
    setDeptSeparatePodium(false)
    setDeptUnitIds([])
    setIsDepartmentDialogOpen(true)
  }

  function openEditDepartment(dept: Department) {
    setEditingDepartment(dept)
    setDeptName(dept.name)
    setDeptType(dept.type)
    setDeptSeparatePodium(Boolean(dept.separatePodium))
    setDeptUnitIds(dept.unitIds ?? [])
    setIsDepartmentDialogOpen(true)
  }

  function toggleDeptUnit(unitId: string) {
    setDeptUnitIds((prev) =>
      prev.includes(unitId)
        ? prev.filter((id) => id !== unitId)
        : [...prev, unitId]
    )
  }

  async function handleSaveDepartment(e: React.FormEvent) {
    e.preventDefault()
    if (!deptName.trim()) {
      toast.error('Informe o nome do departamento.')
      return
    }
    setIsSavingDepartment(true)
    const separatePodium = deptType === 'RECEPTION' && deptSeparatePodium
    const res = editingDepartment
      ? await updateDepartmentAction(editingDepartment.id, {
          name: deptName.trim(),
          type: deptType,
          separatePodium,
          unitIds: deptUnitIds,
        })
      : await createDepartmentAction({
          name: deptName.trim(),
          type: deptType,
          separatePodium,
          unitIds: deptUnitIds,
        })

    if (res.success) {
      toast.success(
        editingDepartment
          ? 'Departamento atualizado com sucesso!'
          : 'Departamento criado com sucesso!'
      )
      setIsDepartmentDialogOpen(false)
      router.refresh()
    } else {
      toast.error(res.message || 'Erro ao salvar departamento.')
    }
    setIsSavingDepartment(false)
  }

  async function confirmDeleteDepartment() {
    if (!deletingDepartment) return
    setIsDeleting(true)
    const result = await deleteDepartmentAction(deletingDepartment.id)
    if (result.success) {
      toast.success('Departamento excluído com sucesso!')
      setDeletingDepartment(null)
      router.refresh()
    } else {
      toast.error(result.message || 'Erro ao excluir departamento.')
    }
    setIsDeleting(false)
  }

  async function confirmDeleteUser() {
    if (!deletingUser) return
    setIsDeleting(true)
    const result = await deleteUserAction(deletingUser.id)
    if (result.success) {
      toast.success('Usuário excluído com sucesso!')
      setDeletingUser(null)
      await loadUsersPage(userPaginationState.page)
    } else {
      toast.error(result.message || 'Erro ao excluir usuário.')
    }
    setIsDeleting(false)
  }

  async function confirmDeleteUnit() {
    if (!deletingUnit) return
    setIsDeleting(true)
    const result = await deleteUnitAction(deletingUnit.id)
    if (result.success) {
      toast.success('Unidade excluída com sucesso!')
      setDeletingUnit(null)
    } else {
      toast.error(result.message || 'Erro ao excluir unidade.')
    }
    setIsDeleting(false)
  }

  async function confirmDeleteSector() {
    if (!deletingSector) return
    setIsDeleting(true)
    const result = await deleteSectorAction(deletingSector.id)
    if (result.success) {
      toast.success('Setor excluído com sucesso!')
      setDeletingSector(null)
    } else {
      toast.error(result.message || 'Erro ao excluir setor.')
    }
    setIsDeleting(false)
  }

  return (
    <Tabs defaultValue={defaultTab} className="w-full">
      <TabsList className="mb-4 flex flex-wrap h-auto gap-1">
        {canManageUsers && <TabsTrigger value="users">Usuários</TabsTrigger>}
        {canManageDepartments && (
          <TabsTrigger value="departments">Departamentos (RH)</TabsTrigger>
        )}
        {canManageStructure && (
          <>
            <TabsTrigger value="units">Unidades</TabsTrigger>
            <TabsTrigger value="sectors">Setores (Estoque)</TabsTrigger>
            <TabsTrigger value="categories">Categorias</TabsTrigger>
          </>
        )}
        {showSefazTab && (
          <TabsTrigger value="sefaz">Integração SEFAZ (A1)</TabsTrigger>
        )}
      </TabsList>

      {canManageUsers && (
        <TabsContent value="users">
          <Card className="border-surface-container shadow-sm">
            <CardHeader className="flex flex-col gap-4 pb-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-xl font-bold text-primary">
                    Usuários e Permissões (PBAC)
                  </CardTitle>
                  {userPaginationState.totalCount > 0 && (
                    <p className="text-xs text-on-surface-variant font-medium mt-1">
                      Exibindo{' '}
                      <span className="font-bold text-on-surface">
                        {usersState.length}
                      </span>{' '}
                      de{' '}
                      <span className="font-bold text-on-surface">
                        {userPaginationState.totalCount}
                      </span>{' '}
                      usuários
                    </p>
                  )}
                </div>

                <CreateUserDialog
                  units={units}
                  activeUnitId={activeUnitId}
                  currentUserRole={currentUserRole}
                  currentUserPermissions={currentUserPermissions}
                  onCreated={() => loadUsersPage(1)}
                />
              </div>

              {/* USER FILTERS & SEARCH CONTROL BAR */}
              <form
                onSubmit={handleUserSearchSubmit}
                className="flex flex-col md:flex-row items-stretch md:items-center gap-3 pt-2"
              >
                <div className="relative flex-1">
                  <Search className="text-on-surface-variant absolute top-2.5 left-2.5 h-4 w-4" />
                  <Input
                    placeholder="Buscar por nome, matrícula ou username..."
                    className="bg-surface pl-8 h-9 text-xs"
                    value={searchUsers}
                    onChange={(e) => setSearchUsers(e.target.value)}
                  />
                  {searchUsers && (
                    <button
                      type="button"
                      onClick={() => setSearchUsers('')}
                      className="absolute right-2.5 top-2.5 text-on-surface-variant hover:text-on-surface cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <UserCheck className="h-4 w-4 text-primary hidden sm:block" />
                  <select
                    value={selectedRoleFilter}
                    onChange={(e) => handleRoleFilterChange(e.target.value)}
                    className="h-9 rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs font-medium focus:ring-1 focus:ring-primary cursor-pointer w-full md:w-44"
                  >
                    <option value="">Todos os Perfis</option>
                    <option value="ADMIN">Administrador</option>
                    <option value="EMPLOYEE">Colaborador</option>
                  </select>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <Building2 className="h-4 w-4 text-primary hidden sm:block" />
                  <select
                    value={selectedUnitFilter}
                    onChange={(e) => handleUnitFilterChange(e.target.value)}
                    className="h-9 rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs font-medium focus:ring-1 focus:ring-primary cursor-pointer w-full md:w-48"
                  >
                    <option value="">Todas as Unidades</option>
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="submit"
                    disabled={isLoadingUsers}
                    size="sm"
                    className="h-9 text-xs font-semibold px-3 cursor-pointer gap-1"
                  >
                    {isLoadingUsers ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Search className="h-3.5 w-3.5" />
                    )}
                    Buscar
                  </Button>

                  {(activeUserSearch ||
                    selectedRoleFilter ||
                    selectedUnitFilter ||
                    searchUsers) && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleClearUserFilters}
                      disabled={isLoadingUsers}
                      className="h-9 text-xs font-medium px-2.5 cursor-pointer text-on-surface-variant hover:text-on-surface"
                    >
                      Limpar
                    </Button>
                  )}
                </div>
              </form>
            </CardHeader>
            <CardContent>
              {isLoadingUsers ? (
                <div className="flex items-center justify-center py-12 text-on-surface-variant gap-2 text-sm">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  Carregando lista de usuários...
                </div>
              ) : usersState.length === 0 ? (
                <div className="text-on-surface-variant py-10 text-center text-sm space-y-2">
                  <p>Nenhum usuário encontrado com os filtros selecionados.</p>
                  {(activeUserSearch ||
                    selectedRoleFilter ||
                    selectedUnitFilter) && (
                    <Button
                      variant="ghost"
                      onClick={handleClearUserFilters}
                      className="text-xs text-primary underline cursor-pointer"
                    >
                      Limpar filtros de pesquisa
                    </Button>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="relative overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-surface-container-highest text-on-surface text-xs uppercase">
                        <tr>
                          <th className="px-4 py-3 font-semibold">
                            Colaborador
                          </th>
                          <th className="px-4 py-3 font-semibold">
                            Perfil & Permissões
                          </th>
                          <th className="px-4 py-3 font-semibold">
                            Departamento
                          </th>
                          <th className="px-4 py-3 font-semibold">Unidade</th>
                          <th className="px-4 py-3 text-right font-semibold">
                            Ações
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-surface-container divide-y">
                        {usersState.map((u) => {
                          const uUnit = units.find(
                            (unit) => unit.id === u.unitId
                          )
                          const perms = u.permissions ?? []
                          const hasMoreThanOnePerm = perms.length > 1
                          const isPermsExpanded = !!expandedPermissions[u.id]
                          const visiblePerms =
                            hasMoreThanOnePerm && !isPermsExpanded
                              ? perms.slice(0, 1)
                              : perms
                          const hiddenPermsCount = perms.length - 1
                          const canEditTarget = isAdmin || u.role !== 'ADMIN'

                          return (
                            <tr
                              key={u.id}
                              className="hover:bg-surface-container-lowest transition-colors"
                            >
                              <td className="px-4 py-3.5">
                                <div className="font-medium text-on-surface">
                                  {u.name}
                                </div>
                                <div className="text-xs text-on-surface-variant font-mono">
                                  {u.employee?.registrationNumber || u.username}
                                </div>
                              </td>
                              <td className="px-4 py-3.5">
                                {u.role === 'ADMIN' ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-primary text-on-primary px-2.5 py-0.5 text-xs font-semibold">
                                    <Shield className="h-3 w-3" />
                                    {ROLE_LABELS.ADMIN} (Total)
                                  </span>
                                ) : (
                                  <div className="flex flex-wrap items-center gap-1.5 max-w-[360px]">
                                    <span className="inline-flex items-center rounded-full bg-surface-container text-on-surface-variant border border-outline-variant/40 px-2 py-0.5 text-[11px] font-medium">
                                      {ROLE_LABELS.EMPLOYEE}
                                    </span>
                                    {perms.length === 0 ? (
                                      <span className="text-[11px] text-on-surface-variant">
                                        Acesso básico
                                      </span>
                                    ) : (
                                      <>
                                        {visiblePerms.map((p) => (
                                          <span
                                            key={p}
                                            className="inline-flex items-center rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 text-[11px] font-medium"
                                          >
                                            {getPermissionLabel(p)}
                                          </span>
                                        ))}
                                        {hasMoreThanOnePerm && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              togglePermissions(u.id)
                                            }
                                            aria-expanded={isPermsExpanded}
                                            title={
                                              isPermsExpanded
                                                ? 'Recolher permissões'
                                                : `Clique para expandir: ${perms
                                                    .slice(1)
                                                    .map(getPermissionLabel)
                                                    .join(', ')}`
                                            }
                                            className="inline-flex items-center gap-1 rounded-md bg-primary/10 hover:bg-primary/20 px-2 py-0.5 text-[11px] font-semibold text-primary ring-1 ring-inset ring-primary/25 transition-colors cursor-pointer"
                                          >
                                            {isPermsExpanded ? (
                                              <>
                                                Recolher
                                                <ChevronUp className="h-3 w-3" />
                                              </>
                                            ) : (
                                              <>
                                                +{hiddenPermsCount} mais
                                                <ChevronDown className="h-3 w-3" />
                                              </>
                                            )}
                                          </button>
                                        )}
                                      </>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3.5 text-xs">
                                {u.employee?.department ? (
                                  <span
                                    className={`inline-flex items-center rounded-full border px-2 py-0.5 font-medium ${DEPARTMENT_TYPE_BADGE_CLASSES[u.employee.department.type]}`}
                                  >
                                    {u.employee.department.name}
                                  </span>
                                ) : (
                                  <span className="text-on-surface-variant">
                                    —
                                  </span>
                                )}
                              </td>
                              <td className="text-on-surface-variant px-4 py-3.5 text-xs">
                                {uUnit
                                  ? uUnit.name
                                  : u.role === 'ADMIN' ||
                                      perms.includes('scope:all_units')
                                    ? 'Todas as Unidades'
                                    : 'Sem Unidade'}
                              </td>
                              <td className="px-4 py-3.5 text-right">
                                {canEditTarget && (
                                  <div className="flex justify-end gap-1.5">
                                    {isAdmin && (
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        title="Redefinir / Alterar Senha"
                                        className="text-on-surface hover:text-amber-500 hover:bg-amber-500/10 h-8 w-8 cursor-pointer"
                                        onClick={() =>
                                          setResettingPasswordUser(u)
                                        }
                                      >
                                        <KeyRound className="h-4 w-4 text-amber-500" />
                                      </Button>
                                    )}
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      title="Editar Usuário e Permissões"
                                      className="text-on-surface hover:text-primary h-8 w-8 cursor-pointer"
                                      onClick={() => setEditingUser(u)}
                                    >
                                      <Pencil className="h-4 w-4" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      title="Excluir Usuário"
                                      className="text-on-surface hover:text-error h-8 w-8 cursor-pointer"
                                      onClick={() => setDeletingUser(u)}
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>

                  {userPaginationState.totalPages > 1 && (
                    <div className="flex items-center justify-between pt-4 border-t border-outline/20 text-xs">
                      <div className="text-on-surface-variant font-medium">
                        Página{' '}
                        <span className="font-bold text-on-surface">
                          {userPaginationState.page}
                        </span>{' '}
                        de{' '}
                        <span className="font-bold text-on-surface">
                          {userPaginationState.totalPages}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={
                            userPaginationState.page <= 1 || isLoadingUsers
                          }
                          onClick={() =>
                            loadUsersPage(userPaginationState.page - 1)
                          }
                          className="h-8 gap-1 text-xs cursor-pointer"
                        >
                          <ChevronLeft className="h-4 w-4" />
                          Anterior
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={
                            userPaginationState.page >=
                              userPaginationState.totalPages || isLoadingUsers
                          }
                          onClick={() =>
                            loadUsersPage(userPaginationState.page + 1)
                          }
                          className="h-8 gap-1 text-xs cursor-pointer"
                        >
                          Próxima
                          <ChevronRight className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      )}

      {/* DEPARTAMENTOS (RH) */}
      {canManageDepartments && (
        <TabsContent value="departments">
          <Card className="border-surface-container shadow-sm">
            <CardHeader className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <CardTitle className="text-xl font-bold text-primary">
                  Departamentos da Clínica (RH)
                </CardTitle>
                <p className="text-xs text-on-surface-variant mt-1">
                  Vinculados às fichas de colaboradores. Departamentos do tipo{' '}
                  <strong>Recepção</strong> alimentam automaticamente as
                  Avaliações e <strong>Coleta</strong> alimentam as Recoletas.
                </p>
              </div>
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <div className="relative w-full sm:w-60">
                  <Search className="text-on-surface-variant absolute top-2.5 left-2.5 h-4 w-4" />
                  <Input
                    placeholder="Buscar departamento..."
                    className="bg-surface pl-8 h-9 text-xs"
                    value={searchDepartments}
                    onChange={(e) => setSearchDepartments(e.target.value)}
                  />
                </div>
                <Button
                  size="sm"
                  onClick={openCreateDepartment}
                  className="h-9 gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  Novo Departamento
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {filteredDepartments.length === 0 ? (
                <p className="text-on-surface-variant text-sm py-6 text-center">
                  Nenhum departamento cadastrado.
                </p>
              ) : (
                <div className="relative overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-surface-container-highest text-on-surface text-xs uppercase">
                      <tr>
                        <th className="px-6 py-3 font-semibold">
                          Departamento
                        </th>
                        <th className="px-6 py-3 font-semibold">
                          Vínculo Operacional
                        </th>
                        <th className="px-6 py-3 font-semibold">
                          Unidades Vinculadas
                        </th>
                        <th className="px-6 py-3 font-semibold">
                          Colaboradores
                        </th>
                        <th className="px-6 py-3 text-right font-semibold">
                          Ações
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-surface-container divide-y">
                      {filteredDepartments.map((dept) => (
                        <tr
                          key={dept.id}
                          className="hover:bg-surface-container-lowest transition-colors"
                        >
                          <td className="text-on-surface px-6 py-4 font-medium">
                            <div className="flex items-center gap-2">
                              <Briefcase className="h-4 w-4 text-primary" />
                              <span>{dept.name}</span>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${DEPARTMENT_TYPE_BADGE_CLASSES[dept.type]}`}
                              >
                                {DEPARTMENT_TYPE_LABELS[dept.type].badge}
                              </span>
                              {dept.type === 'RECEPTION' &&
                                dept.separatePodium && (
                                  <span className="inline-flex items-center rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                    Pódio Separado
                                  </span>
                                )}
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            {dept.units && dept.units.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {dept.units.map((u) => (
                                  <span
                                    key={u.id}
                                    className="inline-flex items-center rounded-full bg-primary/10 border border-primary/25 px-2 py-0.5 text-[11px] font-medium text-primary"
                                  >
                                    {u.name}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="inline-flex items-center rounded-full bg-surface-container border border-outline-variant/40 px-2 py-0.5 text-[11px] font-medium text-on-surface-variant">
                                Todas as unidades
                              </span>
                            )}
                          </td>
                          <td className="text-on-surface-variant px-6 py-4 text-xs font-medium">
                            {dept.employeesCount} vinculado
                            {dept.employeesCount === 1 ? '' : 's'}
                          </td>
                          <td className="px-6 py-4 text-right">
                            <div className="flex justify-end gap-2">
                              <Button
                                variant="ghost"
                                size="icon"
                                title="Editar Departamento"
                                className="text-on-surface hover:text-primary h-8 w-8 cursor-pointer"
                                onClick={() => openEditDepartment(dept)}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                title="Excluir Departamento"
                                className="text-on-surface hover:text-error h-8 w-8 cursor-pointer"
                                onClick={() => setDeletingDepartment(dept)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      )}

      {canManageStructure && (
        <>
          <TabsContent value="units">
            <Card>
              <CardHeader className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                <CardTitle className="text-xl">Unidades (Clínicas)</CardTitle>
                <div className="flex w-full items-center gap-2 sm:w-auto">
                  <div className="relative w-full sm:w-64">
                    <Search className="text-on-surface-variant absolute top-2.5 left-2.5 h-4 w-4" />
                    <Input
                      placeholder="Buscar unidade..."
                      className="bg-surface pl-8"
                      value={searchUnits}
                      onChange={(e) => setSearchUnits(e.target.value)}
                    />
                  </div>
                  <CreateUnitDialog />
                </div>
              </CardHeader>
              <CardContent>
                {filteredUnits.length === 0 ? (
                  <p className="text-on-surface-variant text-sm">
                    Nenhuma unidade encontrada.
                  </p>
                ) : (
                  <div className="relative overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-surface-container-highest text-on-surface text-xs uppercase">
                        <tr>
                          <th className="px-6 py-3 font-semibold">
                            Nome da Unidade
                          </th>
                          <th className="px-6 py-3 font-semibold">
                            Data de Criação
                          </th>
                          <th className="px-6 py-3 text-right font-semibold">
                            Ações
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-surface-container divide-y">
                        {filteredUnits.map((unit) => (
                          <tr
                            key={unit.id}
                            className="hover:bg-surface-container-lowest transition-colors"
                          >
                            <td className="text-on-surface px-6 py-4 font-medium">
                              {unit.name}
                            </td>
                            <td className="text-on-surface-variant px-6 py-4">
                              {new Date(unit.createdAt).toLocaleDateString(
                                'pt-BR'
                              )}
                            </td>
                            <td className="px-6 py-4 text-right">
                              <div className="flex justify-end gap-2">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="text-on-surface hover:text-primary h-8 w-8 cursor-pointer"
                                  onClick={() => setEditingUnit(unit)}
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="text-on-surface hover:text-error h-8 w-8 cursor-pointer"
                                  onClick={() => setDeletingUnit(unit)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="sectors">
            <Card>
              <CardHeader className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <CardTitle className="text-xl">Setores de Estoque</CardTitle>
                  <p className="text-xs text-on-surface-variant mt-1">
                    Cadastro exclusivo para destino de saídas de insumos, itens
                    e fechamentos de caixa (independente dos departamentos do
                    RH).
                  </p>
                </div>
                <div className="flex w-full items-center gap-2 sm:w-auto">
                  <div className="relative w-full sm:w-64">
                    <Search className="text-on-surface-variant absolute top-2.5 left-2.5 h-4 w-4" />
                    <Input
                      placeholder="Buscar setor..."
                      className="bg-surface pl-8"
                      value={searchSectors}
                      onChange={(e) => setSearchSectors(e.target.value)}
                    />
                  </div>
                  <CreateSectorDialog units={units} />
                </div>
              </CardHeader>
              <CardContent>
                {filteredSectors.length === 0 ? (
                  <p className="text-on-surface-variant text-sm">
                    Nenhum setor encontrado.
                  </p>
                ) : (
                  <div className="relative overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-surface-container-highest text-on-surface text-xs uppercase">
                        <tr>
                          <th className="px-6 py-3 font-semibold">
                            Nome do Setor
                          </th>
                          <th className="px-6 py-3 font-semibold">
                            Unidades Vinculadas
                          </th>
                          <th className="px-6 py-3 font-semibold">
                            Data de Criação
                          </th>
                          <th className="px-6 py-3 text-right font-semibold">
                            Ações
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-surface-container divide-y">
                        {filteredSectors.map((sector) => (
                          <tr
                            key={sector.id}
                            className="hover:bg-surface-container-lowest transition-colors"
                          >
                            <td className="text-on-surface px-6 py-4 font-medium">
                              {sector.name}
                            </td>
                            <td className="px-6 py-4">
                              {sector.units && sector.units.length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {sector.units.map((u) => (
                                    <span
                                      key={u.id}
                                      className="inline-flex items-center rounded-full bg-primary/10 border border-primary/25 px-2 py-0.5 text-[11px] font-medium text-primary"
                                    >
                                      {u.name}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span className="inline-flex items-center rounded-full bg-surface-container border border-outline-variant/40 px-2 py-0.5 text-[11px] font-medium text-on-surface-variant">
                                  Todas as unidades
                                </span>
                              )}
                            </td>
                            <td className="text-on-surface-variant px-6 py-4">
                              {new Date(sector.createdAt).toLocaleDateString(
                                'pt-BR'
                              )}
                            </td>
                            <td className="px-6 py-4 text-right">
                              <div className="flex justify-end gap-2">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="text-on-surface hover:text-primary h-8 w-8 cursor-pointer"
                                  onClick={() => setEditingSector(sector)}
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="text-on-surface hover:text-error h-8 w-8 cursor-pointer"
                                  onClick={() => setDeletingSector(sector)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="categories">
            <Card className="border-surface-container shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between pb-4">
                <div>
                  <CardTitle className="text-xl font-bold text-primary">
                    Categorias de Itens
                  </CardTitle>
                  <p className="text-xs text-on-surface-variant font-medium mt-1">
                    Classificações para organizar e filtrar o catálogo de
                    produtos e insumos.
                  </p>
                </div>
                <CreateCategoryDialog />
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="relative">
                  <Search className="text-on-surface-variant absolute top-2.5 left-2.5 h-4 w-4" />
                  <Input
                    placeholder="Buscar categoria..."
                    className="bg-surface pl-8 h-9 text-xs"
                    value={searchCategories}
                    onChange={(e) => setSearchCategories(e.target.value)}
                  />
                  {searchCategories && (
                    <button
                      type="button"
                      onClick={() => setSearchCategories('')}
                      className="absolute right-2.5 top-2.5 text-on-surface-variant hover:text-on-surface cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {filteredCategories.length === 0 ? (
                  <div className="py-8 text-center text-sm text-on-surface-variant">
                    Nenhuma categoria encontrada.
                  </div>
                ) : (
                  <div className="border-surface-container overflow-x-auto rounded-md border">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-surface-container-highest/50 text-xs font-semibold uppercase text-on-surface-variant">
                        <tr>
                          <th className="px-6 py-3">Nome da Categoria</th>
                          <th className="px-6 py-3">Criado em</th>
                          <th className="px-6 py-3 text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-surface-container">
                        {filteredCategories.map((category) => (
                          <tr
                            key={category.id}
                            className="hover:bg-surface-container/50 transition-colors"
                          >
                            <td className="px-6 py-4 font-medium text-on-surface">
                              <div className="flex items-center gap-2">
                                <Tag className="h-4 w-4 text-primary" />
                                <span>{category.name}</span>
                              </div>
                            </td>
                            <td className="px-6 py-4 text-on-surface-variant">
                              {new Date(category.createdAt).toLocaleDateString(
                                'pt-BR'
                              )}
                            </td>
                            <td className="px-6 py-4 text-right">
                              <div className="flex justify-end gap-2">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="text-on-surface hover:text-primary h-8 w-8 cursor-pointer"
                                  onClick={() => setEditingCategory(category)}
                                  title="Editar Categoria"
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </>
      )}

      {/* Create/Edit Department Dialog */}
      <Dialog
        open={isDepartmentDialogOpen}
        onOpenChange={(open) => !open && setIsDepartmentDialogOpen(false)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingDepartment ? 'Editar Departamento' : 'Novo Departamento'}
            </DialogTitle>
            <DialogDescription>
              Defina o nome exibido na ficha dos colaboradores e o vínculo
              operacional (se alimenta Recepção ou Coleta).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveDepartment} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="dept-name">Nome do Departamento</Label>
              <Input
                id="dept-name"
                required
                value={deptName}
                onChange={(e) => setDeptName(e.target.value)}
                placeholder="Ex.: Recepção, Coleta, Faturamento, RH..."
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="dept-type">Vínculo Operacional</Label>
              <select
                id="dept-type"
                value={deptType}
                onChange={(e) => setDeptType(e.target.value as DepartmentType)}
                className="h-10 w-full rounded-md border border-outline bg-surface px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
              >
                <option value="GENERAL">
                  Geral (RH, Financeiro, Administrativo, Estoque...)
                </option>
                <option value="RECEPTION">
                  Recepção / Atendimento (Aparece em Avaliações)
                </option>
                <option value="COLLECTION">
                  Coleta Laboratorial (Aparece em Recoletas)
                </option>
              </select>
              <p className="text-xs text-on-surface-variant">
                {DEPARTMENT_TYPE_LABELS[deptType].description}
              </p>
            </div>

            {deptType === 'RECEPTION' && (
              <label className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={deptSeparatePodium}
                  onChange={(e) => setDeptSeparatePodium(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-primary cursor-pointer"
                />
                <span className="space-y-0.5">
                  <strong className="block text-on-surface">
                    Pódio de Avaliações Separado (Bonificação)
                  </strong>
                  <span className="block text-on-surface-variant leading-snug">
                    Marque para setores como <em>Call Center</em> que ficam na
                    Matriz mas precisam de ranking/pódio separado da Recepção
                    (sem precisar criar uma unidade falsa).
                  </span>
                </span>
              </label>
            )}

            {units.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs font-semibold">
                    Unidades Vinculadas
                  </Label>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setDeptUnitIds(units.map((u) => u.id))}
                      className="text-primary hover:underline cursor-pointer"
                    >
                      Marcar todas
                    </button>
                    <span className="text-on-surface-variant/50">•</span>
                    <button
                      type="button"
                      onClick={() => setDeptUnitIds([])}
                      className="text-on-surface-variant hover:text-on-surface hover:underline cursor-pointer"
                    >
                      Todas (global)
                    </button>
                  </div>
                </div>
                <div className="rounded-lg border border-surface-container bg-surface-container-low/60 p-2.5 space-y-1.5 max-h-44 overflow-y-auto">
                  {units.map((unit) => {
                    const checked = deptUnitIds.includes(unit.id)
                    return (
                      <label
                        key={unit.id}
                        className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-xs hover:bg-surface-container cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDeptUnit(unit.id)}
                          className="h-4 w-4 accent-primary cursor-pointer"
                        />
                        <span className="font-medium text-on-surface">
                          {unit.name}
                        </span>
                      </label>
                    )
                  })}
                </div>
                <p className="text-[11px] text-on-surface-variant">
                  {deptUnitIds.length === 0
                    ? 'Nenhuma unidade específica marcada: o departamento (e seu pódio separado, se ativo) aparecerá em todas as unidades.'
                    : `Restrito à(s) ${deptUnitIds.length} unidade(s) selecionada(s).`}
                </p>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsDepartmentDialogOpen(false)}
                disabled={isSavingDepartment}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={isSavingDepartment}
                className="cursor-pointer"
              >
                {isSavingDepartment ? 'Salvando...' : 'Salvar'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Department Confirmation Dialog */}
      <Dialog
        open={!!deletingDepartment}
        onOpenChange={(open) => !open && setDeletingDepartment(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir Departamento</DialogTitle>
            <DialogDescription>
              Tem certeza que deseja excluir o departamento{' '}
              <span className="font-semibold text-on-surface">
                {deletingDepartment?.name}
              </span>
              ? Os colaboradores vinculados permanecerão cadastrados (apenas sem
              departamento definido).
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-4">
            <Button
              variant="outline"
              onClick={() => setDeletingDepartment(null)}
              disabled={isDeleting}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmDeleteDepartment}
              disabled={isDeleting}
              className="bg-red-600 hover:bg-red-700 text-white font-semibold"
            >
              {isDeleting ? 'Excluindo...' : 'Confirmar Exclusão'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit User Dialog */}
      {editingUser && (
        <UpdateUserDialog
          user={editingUser}
          units={units}
          activeUnitId={activeUnitId}
          currentUserRole={currentUserRole}
          currentUserPermissions={currentUserPermissions}
          onClose={() => setEditingUser(null)}
          onUpdated={() => loadUsersPage(userPaginationState.page)}
        />
      )}

      {/* Reset User Password Dialog (Admin Only) */}
      {resettingPasswordUser && (
        <ResetPasswordDialog
          user={resettingPasswordUser}
          onClose={() => setResettingPasswordUser(null)}
        />
      )}

      {/* Edit Unit Dialog */}
      {editingUnit && (
        <UpdateUnitDialog
          unit={editingUnit}
          onClose={() => setEditingUnit(null)}
        />
      )}

      {/* Edit Sector Dialog */}
      {editingSector && (
        <UpdateSectorDialog
          sector={editingSector}
          units={units}
          onClose={() => setEditingSector(null)}
        />
      )}

      {/* Edit Category Dialog */}
      {editingCategory && (
        <UpdateCategoryDialog
          category={editingCategory}
          open={!!editingCategory}
          onOpenChange={(open) => !open && setEditingCategory(null)}
        />
      )}

      {/* Delete User Confirmation Dialog */}
      <Dialog
        open={!!deletingUser}
        onOpenChange={(open) => !open && setDeletingUser(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir Usuário</DialogTitle>
            <DialogDescription>
              Tem certeza que deseja excluir o usuário{' '}
              <span className="font-semibold text-on-surface">
                {deletingUser?.name}
              </span>
              ? Esta ação não pode ser desfeita.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-4">
            <Button
              variant="outline"
              onClick={() => setDeletingUser(null)}
              disabled={isDeleting}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmDeleteUser}
              disabled={isDeleting}
              className="bg-red-600 hover:bg-red-700 text-white font-semibold"
            >
              {isDeleting ? 'Excluindo...' : 'Confirmar Exclusão'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Unit Confirmation Dialog */}
      <Dialog
        open={!!deletingUnit}
        onOpenChange={(open) => !open && setDeletingUnit(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir Unidade</DialogTitle>
            <DialogDescription>
              Tem certeza que deseja excluir a unidade{' '}
              <span className="font-semibold text-on-surface">
                {deletingUnit?.name}
              </span>
              ? Esta ação não pode ser desfeita.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-4">
            <Button
              variant="outline"
              onClick={() => setDeletingUnit(null)}
              disabled={isDeleting}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmDeleteUnit}
              disabled={isDeleting}
              className="bg-red-600 hover:bg-red-700 text-white font-semibold"
            >
              {isDeleting ? 'Excluindo...' : 'Confirmar Exclusão'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {showSefazTab && (
        <TabsContent value="sefaz">
          <SefazCertificatesPanel initialData={sefazData} units={units} />
        </TabsContent>
      )}

      {/* Delete Sector Confirmation Dialog */}
      <Dialog
        open={!!deletingSector}
        onOpenChange={(open) => !open && setDeletingSector(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir Setor</DialogTitle>
            <DialogDescription>
              Tem certeza que deseja excluir o setor{' '}
              <span className="font-semibold text-on-surface">
                {deletingSector?.name}
              </span>
              ? Esta ação não pode ser desfeita.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-4">
            <Button
              variant="outline"
              onClick={() => setDeletingSector(null)}
              disabled={isDeleting}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmDeleteSector}
              disabled={isDeleting}
              className="bg-red-600 hover:bg-red-700 text-white font-semibold"
            >
              {isDeleting ? 'Excluindo...' : 'Confirmar Exclusão'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Tabs>
  )
}
