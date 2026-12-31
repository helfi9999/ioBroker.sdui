'use strict';

const path = require('node:path');
const { tests } = require('@iobroker/testing');

tests.integration(path.join(__dirname, '..'), {
    controllerVersion: 'latest',

    defineAdditionalTests({suite}) {
        suite('Private PDF IPC security', getHarness => {
            it('rejects unauthorized messages through the real controller', async function() {
                this.timeout(30000);

                const harness = getHarness();
                await harness.startAdapterAndWait();

                const response = await new Promise((resolve, reject) => {
                    const timer = setTimeout(
                        () => reject(new Error('No IPC reply within 15 seconds')),
                        15000
                    );

                    harness.sendTo(
                        'sdui.0',
                        'requestPrivatePdf',
                        {
                            userId: 'system.user.admin',
                            newsId: '123',
                            attachmentId: '456'
                        },
                        reply => {
                            clearTimeout(timer);
                            resolve(reply);
                        }
                    );
                });

                // The harness forwards the entire ioBroker message object.
                const result = response?.message ?? response;

                const assert = require('node:assert/strict');
                assert.equal(result?.authorized, false);
                assert.equal(result?.available, false);
            });
        });
    },
});
