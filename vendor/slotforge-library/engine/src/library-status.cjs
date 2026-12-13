'use strict';
                                                                  
const path                             = require('node:path');
// Desktop-only metadata for the already opened, identity-checked main Store.
// Do not resolve/bootstrap another library, inspect peers, or hydrate records.
/** What libraryStatus() reads of the Store: its identity, its name and its file. */
                    
                                                                                                          
                               
  
/** root: the shared registration folder, or null for a library that is not shared. */
function libraryStatus(store             , root               ) {
  return {
    shared: !!root,
    databaseId: store.data.id,
    name: store.data.settings.name,
    file: store.file || '',
    folder: store.file ? path.dirname(store.file) : '',
    registrationFolder: root || ''
  };
}
const api = { libraryStatus };
module.exports = api;
                                       
