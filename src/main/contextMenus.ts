import { BrowserWindow, dialog, Menu, MenuItemConstructorOptions } from 'electron'
import { byName, TAG_COLORS, tagColor, tagName } from '../shared/tags'
import type { MenuEvent } from '../shared/types'
import type { Library } from './library'

// Native right-click menus for library items, folders and tags.

interface Deps {
  library: Library
  getWindow: () => BrowserWindow | null
  send: (event: MenuEvent) => void
}

export function createContextMenus({ library, getWindow, send }: Deps) {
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

    const tags = [...library.data.tags].sort((a, b) => byName(tagName(a), tagName(b)))
    template.push({
      label: 'Tags',
      submenu: [
        ...tags.map((tag): MenuItemConstructorOptions => {
          const all = items.every((i) => i.tagIds.includes(tag.id))
          return {
            label: `${tagColor(tag.color).emoji}  ${tagName(tag)}`,
            type: 'checkbox',
            checked: all,
            click: () => library.setTag(itemIds, tag.id, !all)
          }
        }),
        ...(tags.length ? [{ type: 'separator' } as const] : []),
        { label: 'New Tag…', click: () => send({ type: 'newTag', itemIds }) }
      ]
    })

    const folders = folderList()
    template.push({
      label: 'Folders',
      submenu: [
        ...folders.map((f): MenuItemConstructorOptions => {
          const all = items.every((i) => i.folderIds.includes(f.id))
          return {
            label: f.label,
            type: 'checkbox',
            checked: all,
            click: () => (all ? library.removeFromFolder(itemIds, f.id) : library.addToFolder(itemIds, f.id, null))
          }
        }),
        ...(folders.length ? [{ type: 'separator' } as const] : []),
        {
          label: 'New Folder…',
          click: () => {
            const folder = library.createFolder('New Folder', null)
            library.addToFolder(itemIds, folder.id, null)
            send({ type: 'renameFolder', id: folder.id })
          }
        }
      ]
    })

    const here = ctx.folderId ? library.folder(ctx.folderId) : undefined
    if (here && items.some((i) => i.folderIds.includes(here.id))) {
      template.push({ label: `Remove from “${here.name}”`, click: () => library.removeFromFolder(itemIds, here.id) })
    }

    template.push({ type: 'separator' })
    if (single?.type === 'image') {
      const isStandby = library.data.standbyId === single.id
      template.push({
        label: isStandby ? 'Stop Using as Standby Screen' : 'Use as Standby Screen',
        click: () => library.setStandby(isStandby ? null : single.id)
      })
    }
    if (single) template.push({ label: 'Show in Finder', click: () => library.reveal(single.id) })
    template.push(
      { type: 'separator' },
      {
        label: items.length > 1 ? `Remove ${items.length} Items from Library…` : 'Remove from Library…',
        click: async () => {
          const ok = await confirm(
            items.length > 1 ? `Remove ${items.length} items from JonVision?` : `Remove “${items[0].name}” from JonVision?`,
            items.length > 1 ? 'The files will be moved to the Trash.' : 'The file will be moved to the Trash.',
            'Move to Trash'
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

  return { itemMenu, folderMenu, tagMenu }
}
