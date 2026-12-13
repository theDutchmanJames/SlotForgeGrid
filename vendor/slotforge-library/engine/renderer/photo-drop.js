// Photos dragged in from Explorer. A drop lands where the photo belongs:
// - a car card, a collection row or an open car page: the car's photos (main photo first if it has none);
// - a part card: the part editor opens with the photo in it, ready to save;
// - anywhere else with a photo button (new car form, job photos, toolbox items, reference
//   photos): that button's flow runs with the dropped photo instead of the file dialog.
// The window reads the file's bytes; the main process checks them exactly like a picked file.
(() => {
  const PHOTO_BUTTONS = ['add-photo', 'main-photo', 'form-photo', 'job-photo', 'item-photo', 'history-photo']
    .map(a => `[data-action="${a}"]`)
    .join(',');
  const IMAGE = /\.(?:png|jpe?g|webp)$/i,
    MAX_BYTES = 25 * 1024 * 1024,
    MAX_CAR_PHOTOS = 12;
               
                                                    
                                                     
                                                       
                                                                 
  let highlighted                     = null;

  const carName = (id        ) => db?.cars.find(c => c.id === id)?.name || 'this car';
  const partName = (id        ) => db?.parts.find(p => p.id === id)?.name || 'this part';
  const supplyName = (id        ) => db?.supplies.find(s => s.id === id)?.name || 'this item';

  /** Where a drop at this element would go, or null when nothing takes a photo there. */
  function targetAt(element                    )                {
    if (!(element instanceof Element) || !db || !local()) return null;
    const dialog = document.querySelector                   ('#dialog');
    if (dialog?.open) {
      // A form is open: only its own photo button counts.
      const button = dialog.querySelector             (PHOTO_BUTTONS);
      return button && dialog.contains(element) ? { kind: 'button', button, zone: dialog } : null;
    }
    const card = element.closest             ('.car-card, tbody tr');
    const open = card?.querySelector             ('[data-action="open-car"][data-id]');
    if (card && open && db.cars.some(c => c.id === open.dataset.id)) return { kind: 'car', id: open.dataset.id , zone: card };
    // A part's bag or its hanging label in the Parts cabinet; a tool or bottle in Workshop supplies.
    const part = element.closest             ('[data-action="select-part"][data-id], [data-photo-part]'),
      partId = part?.dataset.photoPart || part?.dataset.id;
    if (part && partId && db.parts.some(p => p.id === partId)) return { kind: 'part', id: partId, zone: part };
    const supply = element.closest             ('[data-photo-supply]'),
      supplyId = supply?.dataset.photoSupply;
    if (supply && supplyId && db.supplies.some(s => s.id === supplyId)) return { kind: 'supply', id: supplyId, zone: supply };
    const main = document.querySelector             ('main');
    if (!main?.contains(element)) return null;
    for (let at                 = element; at && at !== main.parentElement; at = at.parentElement) {
      const button = at.querySelector             (PHOTO_BUTTONS);
      if (!button) continue;
      if (['add-photo', 'main-photo'].includes(button.dataset.action ) && button.dataset.id)
        return { kind: 'car', id: button.dataset.id, zone: at                };
      return { kind: 'button', button, zone: at                };
    }
    // An open car page without a photo button on this tab still takes photos for its car.
    if (page === 'Cars' && carId && car()) return { kind: 'car', id: carId, zone: main };
    return null;
  }

  function label(target        ) {
    if (target.kind === 'car') return 'Drop to add the photo to ' + carName(target.id);
    if (target.kind === 'part') return 'Drop to give ' + partName(target.id) + ' this photo';
    if (target.kind === 'supply') return 'Drop to give ' + supplyName(target.id) + ' this photo';
    return 'Drop to use this photo';
  }

  function highlight(zone                    , text = '') {
    if (highlighted && highlighted !== zone) {
      highlighted.classList.remove('photo-drop-target');
      delete highlighted.dataset.photoDrop;
    }
    highlighted = zone;
    if (zone) {
      zone.classList.add('photo-drop-target');
      zone.dataset.photoDrop = text;
    }
  }

  const hasFiles = (event           ) => !!event.dataTransfer?.types.includes('Files');

  async function read(file      ) {
    if (!IMAGE.test(file.name)) throw Error(file.name + ' is not a PNG, JPEG or WebP photo.');
    if (file.size > MAX_BYTES) throw Error('Choose an image smaller than 25 MB.');
    const url = await new Promise        ((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(Error(file.name + ' could not be read.'));
      reader.readAsDataURL(file);
    });
    return { name: file.name, base64: url.slice(url.indexOf(',') + 1) };
  }

  /** The car's photos: the first becomes the main photo when the car has none, the rest join the gallery. */
  async function addToCar(id        , files        ) {
    const imported                                   = [];
    for (const file of files.slice(0, MAX_CAR_PHOTOS)) {
      const picked                                        = await api('file', 'image-drop', await read(file));
      if (picked) imported.push(picked);
    }
    if (!imported.length) return;
    const c = db.cars.find(c => c.id === id);
    if (!c) throw Error('This car is no longer in the collection.');
    const data                                           = {};
    if (!c.picture) data.picture = imported.shift() .data;
    if (imported.length) data.photos = [...(c.photos || []), ...imported.map(p => ({ id: crypto.randomUUID(), ...p }))];
    await change('car.save', { id, revision: c.revision, data });
    render();
    const count = (data.picture ? 1 : 0) + imported.length;
    toast(
      count === 1 && data.picture
        ? `Main photo added to ${c.name}.`
        : `${count === 1 ? 'Photo' : count + ' photos'} added to ${c.name}.`
    );
  }

  /** Runs the photo button's own flow; its file picker takes the dropped photo (see api() in app.ts). */
  async function useButton(button             , file      ) {
    droppedImage = { ...(await read(file)), at: Date.now() };
    button.click();
  }

  document.addEventListener('dragover', event => {
    if (!hasFiles(event)) return;
    event.preventDefault(); // Never let a dropped file open in the window.
    const target = actionBusy || modalSaving ? null : targetAt(event.target);
    event.dataTransfer .dropEffect = target ? 'copy' : 'none';
    highlight(target?.zone || null, target ? label(target) : '');
  });
  document.addEventListener('dragleave', event => {
    if (!event.relatedTarget) highlight(null); // Left the window.
  });
  document.addEventListener('drop', async event => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    highlight(null);
    const target = actionBusy || modalSaving ? null : targetAt(event.target);
    const files = [...(event.dataTransfer?.files || [])];
    if (!target || !files.length) return;
    try {
      if (target.kind === 'car') {
        actionBusy = true;
        try {
          await addToCar(target.id, files);
        } finally {
          actionBusy = false;
        }
      } else if (target.kind === 'part' || target.kind === 'supply') {
        const dropped = await read(files[0]);
        if (target.kind === 'part') editPart(target.id);
        else editSupply(target.id);
        const button = document.querySelector             ('#dialog [data-action="item-photo"]');
        if (!button) throw Error('This item cannot take a photo here.');
        droppedImage = { ...dropped, at: Date.now() };
        button.click();
      } else await useButton(target.button, files[0]);
      if (files.length > 1 && target.kind !== 'car') toast('Only the first photo was used here.');
    } catch (error) {
      toast((error         ).message, true);
    }
  });
})();
