import { BrowserWindow, dialog, Menu, MenuItemConstructorOptions } from 'electron'
import { byName, TAG_COLORS, tagColor, tagName } from '../shared/tags'
import type { MediaItem, MenuEvent, Note, NoteExportFormat } from '../shared/types'
import { platformWords } from '../shared/platform'
import type { Library } from './library'

const words = platformWords(process.platform)

// Native right-click menus for library items, folders and tags.

interface Deps {
  library: Library
  getWindow: () => BrowserWindow | null
  send: (event: MenuEvent) => void
  exportNote: (id: string, format: NoteExportFormat) => void
}

export function createContextMenus({ library, getWindow, send, exportNote }: Deps) {
  const popup = (template: MenuItemConstructorOptions[]): void => {
    const win = getWindow()
    if (win) Menu.buildFromTemplate(template).popup({ window: win })
  }

  /** All folders in tree order, labelled with their full path. */
  const folderList = (): { id: string; label: string }[] => {
    const out: { id: string; label: string }[] = []
    const walk = (parentId: string | null, prefix: string): void => {
      const children = library.data.folders.filter((f) => f.parentId === parentId).sort((a, b) => byName(a.name, b.name))
      for (const f of children) {
        const label = prefix ? `${prefix} / ${f.name}` : f.name
        out.push({ id: f.id, label })
        walk(f.id, label)
      }
    }
    walk(null, '')
    return out
  }

  async function confirm(message: string, detail: string, action: string): Promise<boolean> {
    const win = getWindow()
    if (!win) return false
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning',
      message,
      detail,
      buttons: [action, 'Cancel'],
      defaultId: 0,
      cancelId: 1
    })
    return response === 0
  }

  /** Tags and Folders submenus, shared by pictures/videos/music and notes. */
  function organiseMenus(members: (MediaItem | Note)[]): MenuItemConstructorOptions[] {
    const ids = members.map((m) => m.id)
    const tags = [...library.data.tags].sort((a, b) => byName(tagName(a), tagName(b)))
    const folders = folderList()
    return [
      {
        label: 'Tags',
        submenu: [
          ...tags.map((tag): MenuItemConstructorOptions => {
            const all = members.every((m) => m.tagIds.includes(tag.id))
            return {
              label: `${tagColor(tag.color).emoji}  ${tagName(tag)}`,
              type: 'checkbox',
              checked: all,
              click: () => library.setTag(ids, tag.id, !all)
            }
          }),
          ...(tags.length ? [{ type: 'separator' } as const] : []),
          { label: 'New Tag…', click: () => send({ type: 'newTag', itemIds: ids }) }
        ]
      },
      {
        label: 'Folders',
        submenu: [
          ...folders.map((f): MenuItemConstructorOptions => {
            const all = members.every((m) => m.folderIds.includes(f.id))
            return {
              label: f.label,
              type: 'checkbox',
              checked: all,
              click: () => (all ? library.removeFromFolder(ids, f.id) : library.addToFolder(ids, f.id, null))
            }
          }),
          ...(folders.length ? [{ type: 'separator' } as const] : []),
          {
            label: 'New Folder…',
            click: () => {
              const folder = library.createFolder('New Folder', null)
              library.addToFolder(ids, folder.id, null)
              send({ type: 'renameFolder', id: folder.id })
            }
          }
        ]
      }
    ]
  }

  function noteMenu(id: string, ctx: { folderId: string | null }): void {
    const note = library.note(id)
    if (!note) return
    const here = ctx.folderId ? library.folder(ctx.folderId) : undefined
    const template: MenuItemConstructorOptions[] = [
      { label: 'Rename…', click: () => send({ type: 'renameNote', id }) },
      {
        label: note.favorite ? 'Remove from Favourites' : 'Add to Favourites',
        click: () => library.setFavorite([id], !note.favorite)
      },
      ...organiseMenus([note])
    ]
    if (here && note.folderIds.includes(here.id)) {
      template.push({ label: `Remove from “${here.name}”`, click: () => library.removeFromFolder([id], here.id) })
    }
    template.push(
      { type: 'separator' },
      { label: 'Export as PDF…', click: () => exportNote(id, 'pdf') },
      { label: 'Export as Word Document…', click: () => exportNote(id, 'docx') },
      { label: 'Export as Web Page…', click: () => exportNote(id, 'html') },
      { label: 'Print…', click: () => exportNote(id, 'print') },
      { type: 'separator' },
      {
        label: 'Delete Note…',
        click: async () => {
          const ok = await confirm(
            `Delete “${note.title || 'Untitled note'}”?`,
            `The note will be moved to the ${words.trash}.`,
            'Delete Note'
          )
          if (ok) await library.deleteNote(id)
        }
      }
    )
    popup(template)
  }

  function itemMenu(ids: string[], ctx: { folderId: string | null }): void {
    const items = ids.map((id) => library.get(id)).filter((i) => i !== undefined)
    if (!items.length) return
    const itemIds = items.map((i) => i.id)
    const single = items.length === 1 ? items[0] : null
    const allFavourite = items.every((i) => i.favorite)
    const template: MenuItemConstructorOptions[] = []

    if (single) template.push({ label: 'Rename…', click: () => send({ type: 'rename', id: single.id }) })
    template.push({
      label: allFavourite ? 'Remove from Favourites' : 'Add to Favourites',
      click: () => library.setFavorite(itemIds, !allFavourite)
    })

    template.push(...organiseMenus(items))

    const here = ctx.folderId ? library.folder(ctx.folderId) : undefined
    if (here && items.some((i) => i.folderIds.includes(here.id))) {
      template.push({ label: `Remove from “${here.name}”`, click: () => library.removeFromFolder(itemIds, here.id) })
    }

    if (items.every((i) => i.type === 'audio')) {
      const board = library.data.soundboard
      const allOnBoard = items.every((i) => board.includes(i.id))
      template.push({ type: 'separator' })
      if (single) template.push({ label: 'Play as Ambience', click: () => send({ type: 'playAmbience', id: single.id }) })
      template.push({
        label: allOnBoard ? 'Remove from Soundboard' : 'Add to Soundboard',
        enabled: allOnBoard || board.length < 12,
        click: () =>
          library.setSoundboard(
            allOnBoard ? board.filter((id) => !itemIds.includes(id)) : [...board, ...itemIds.filter((id) => !board.includes(id))]
          )
      })
    }

    template.push({ type: 'separator' })
    if (single?.type === 'image') {
      const isStandby = library.data.standbyId === single.id
      template.push({
        label: isStandby ? 'Stop Using as Standby Screen (back to holding slide)' : 'Use as Standby Screen',
        click: () => library.setStandby(isStandby ? null : single.id)
      })
    }
    if (single) template.push({ label: words.showInFileManager, click: () => library.reveal(single.id) })
    template.push(
      { type: 'separator' },
      {
        label: items.length > 1 ? `Remove ${items.length} Items from Library…` : 'Remove from Library…',
        click: async () => {
          const ok = await confirm(
            items.length > 1 ? `Remove ${items.length} items from JonVision?` : `Remove “${items[0].name}” from JonVision?`,
            `${items.length > 1 ? 'The files' : 'The file'} will be moved to the ${words.trash}.`,
            `Move to ${words.trash}`
          )
          if (ok) for (const id of itemIds) await library.remove(id)
        }
      }
    )
    popup(template)
  }

  function folderMenu(id: string): void {
    const folder = library.folder(id)
    if (!folder) return
    popup([
      {
        label: 'New Subfolder',
        click: () => send({ type: 'renameFolder', id: library.createFolder('New Folder', id).id })
      },
      { label: 'Rename…', click: () => send({ type: 'renameFolder', id }) },
      ...(folder.parentId
        ? [{ label: 'Move to Top Level', click: () => void library.moveFolder(id, null) } as MenuItemConstructorOptions]
        : []),
      { type: 'separator' },
      {
        label: 'Delete Folder…',
        click: async () => {
          const { subfolders, items } = library.folderStats(id)
          const extra = subfolders ? ` and its ${subfolders === 1 ? 'subfolder' : `${subfolders} subfolders`}` : ''
          const ok =
            !items && !subfolders
              ? true
              : await confirm(
                  `Delete the folder “${folder.name}”${extra}?`,
                  'The pictures, videos and music inside stay in your library.',
                  'Delete Folder'
                )
          if (ok) library.deleteFolder(id)
        }
      }
    ])
  }

  function tagMenu(id: string): void {
    const tag = library.tag(id)
    if (!tag) return
    popup([
      { label: 'Rename…', click: () => send({ type: 'renameTag', id }) },
      {
        label: 'Colour',
        submenu: TAG_COLORS.map((c) => ({
          label: `${c.emoji}  ${c.label}`,
          type: 'radio' as const,
          checked: tag.color === c.key,
          click: () => library.updateTag(id, { color: c.key })
        }))
      },
      { type: 'separator' },
      {
        label: 'Delete Tag…',
        click: async () => {
          const used = library.data.items.filter((i) => i.tagIds.includes(id)).length
          const ok =
            !used ||
            (await confirm(
              `Delete the tag “${tagName(tag)}”?`,
              `It will be taken off ${used === 1 ? '1 item' : `${used} items`}. The items stay in your library.`,
              'Delete Tag'
            ))
          if (ok) library.deleteTag(id)
        }
      }
    ])
  }

  return { itemMenu, noteMenu, folderMenu, tagMenu }
}
